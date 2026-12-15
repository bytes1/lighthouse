// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {WebAuthnVerifier} from "../src/WebAuthnVerifier.sol";
import {LighthouseGasKeyRegistry} from "../src/LighthouseGasKeyRegistry.sol";
import {LighthouseWallet} from "../src/LighthouseWallet.sol";
import {LighthouseWalletFactory} from "../src/LighthouseWalletFactory.sol";
import {WebAuthnAssertion} from "../src/interfaces/IWebAuthnVerifier.sol";
import {VmAddress} from "./utils/Vm.sol";
import {WebAuthnTestHelper} from "./utils/WebAuthnTestHelper.sol";

contract MockERC20 {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        require(balanceOf[msg.sender] >= amount, "insufficient");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract NonStandardERC20 {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    // Intentionally omits boolean return value (USDT-style) to test SafeERC20 compatibility.
    function transfer(address to, uint256 amount) external {
        require(balanceOf[msg.sender] >= amount, "insufficient");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
    }
}

contract MockTarget {
    uint256 public storedValue;
    address public lastCaller;
    uint256 public lastValue;

    function setValue(uint256 newValue) external payable returns (bytes32) {
        storedValue = newValue;
        lastCaller = msg.sender;
        lastValue = msg.value;
        return keccak256(abi.encode(newValue, msg.sender, msg.value));
    }
}

contract ReentrantAttacker {
    LighthouseWallet public immutable wallet;
    LighthouseWallet.OwnerOperation public storedOp;
    WebAuthnAssertion public storedAssertion;
    bool public attemptedReentry;
    bool public reentryReverted;

    constructor(LighthouseWallet _wallet) {
        wallet = _wallet;
    }

    function arm(
        LighthouseWallet.OwnerOperation calldata op,
        WebAuthnAssertion calldata assertion
    ) external {
        storedOp = op;
        storedAssertion = assertion;
    }

    receive() external payable {
        if (!attemptedReentry) {
            attemptedReentry = true;
            try wallet.executeWithPasskey(storedOp, storedAssertion) {
                reentryReverted = false;
            } catch {
                reentryReverted = true;
            }
        }
    }
}

contract LighthouseWalletTest {
    WebAuthnVerifier internal verifier;
    LighthouseGasKeyRegistry internal registry;
    LighthouseWalletFactory internal factory;
    LighthouseWallet internal wallet;
    MockERC20 internal token;
    NonStandardERC20 internal nonStdToken;
    MockTarget internal target;

    uint256 internal constant OWNER_PK =
        0x4b91d415f7c2a30e8e9d612438f9ab01c2d3e4f5a6b7c8d9e0f1021324354657;
    uint256 internal constant OTHER_PK =
        0x111122223333444455556666777788889999aaaabbbbccccddddeeeeffff0001;

    bytes32 internal ownerQx;
    bytes32 internal ownerQy;
    bytes32 internal otherQx;
    bytes32 internal otherQy;

    bytes32 internal constant RP_ID_HASH =
        0x49960de5880e8c687434170f6476605b8fe4aeb9a28632c7995cf3ba831d9763;
    string internal constant ORIGIN = "http://localhost:8787";
    bytes32 internal constant USER_SALT = keccak256("lighthouse-test-wallet-0");

    address internal constant RELAYER = address(0xBEEF01);
    address internal constant RECIPIENT = address(0xCAFE01);

    function setUp() public {
        require(RP_ID_HASH == sha256("localhost"), "RP_ID_HASH constant mismatch");
        VmAddress.vm.warp(1_700_000_000);
        VmAddress.vm.chainId(688689);

        verifier = new WebAuthnVerifier();
        registry = new LighthouseGasKeyRegistry();
        factory = new LighthouseWalletFactory(address(verifier), address(registry));

        (uint256 x, uint256 y) = VmAddress.vm.publicKeyP256(OWNER_PK);
        ownerQx = bytes32(x);
        ownerQy = bytes32(y);

        (uint256 ox, uint256 oy) = VmAddress.vm.publicKeyP256(OTHER_PK);
        otherQx = bytes32(ox);
        otherQy = bytes32(oy);

        wallet = LighthouseWallet(
            payable(factory.createWallet(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, USER_SALT))
        );
        VmAddress.vm.deal(address(wallet), 10 ether);

        token = new MockERC20();
        token.mint(address(wallet), 1_000_000e6);

        nonStdToken = new NonStandardERC20();
        nonStdToken.mint(address(wallet), 500_000e6);

        target = new MockTarget();
    }

    function _signOp(
        LighthouseWallet targetWallet,
        LighthouseWallet.OwnerOperation memory op,
        uint256 pk
    ) internal view returns (WebAuthnAssertion memory) {
        bytes32 digest = targetWallet.getOperationDigest(op);
        return WebAuthnTestHelper.signAssertion(pk, digest, RP_ID_HASH, ORIGIN);
    }

    function testDeterministicCreate2PredictionAndInit() public {
        bytes32 salt2 = keccak256("wallet-2");
        address predicted = factory.predictWalletAddress(
            ownerQx,
            ownerQy,
            RP_ID_HASH,
            ORIGIN,
            salt2
        );
        require(!factory.isDeployed(predicted), "must not be deployed beforehand");

        address deployed = factory.createWallet(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, salt2);
        require(deployed == predicted, "CREATE2 address mismatch");
        require(factory.isDeployed(deployed), "must be deployed after");

        LighthouseWallet w2 = LighthouseWallet(payable(deployed));
        require(w2.initialized(), "must be initialized");
        (bytes32 qx, bytes32 qy) = w2.ownerPublicKey();
        require(qx == ownerQx && qy == ownerQy, "owner key mismatch");
        require(w2.rpIdHash() == RP_ID_HASH, "rpIdHash mismatch");
        require(keccak256(bytes(w2.allowedOrigin())) == keccak256(bytes(ORIGIN)), "origin mismatch");
        require(w2.nonce() == 0, "initial nonce must be 0");
    }

    function testDifferentIdentityParametersYieldDistinctAddresses() public view {
        address a = factory.predictWalletAddress(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, USER_SALT);
        address b = factory.predictWalletAddress(otherQx, otherQy, RP_ID_HASH, ORIGIN, USER_SALT);
        address c = factory.predictWalletAddress(ownerQx, ownerQy, sha256("other"), ORIGIN, USER_SALT);
        address d = factory.predictWalletAddress(ownerQx, ownerQy, RP_ID_HASH, "https://app.example", USER_SALT);
        address e = factory.predictWalletAddress(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, keccak256("other-salt"));

        require(a != b && a != c && a != d && a != e, "salt must bind all identity parameters");
    }

    function testDuplicateDeploymentAndTakeoverProtection() public {
        // Duplicate wallet deployment reverts
        VmAddress.vm.expectRevert();
        factory.createWallet(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, USER_SALT);

        // Implementation contract cannot be initialized directly
        address impl = factory.implementation();
        VmAddress.vm.expectRevert(LighthouseWallet.UnauthorizedInitializer.selector);
        LighthouseWallet(payable(impl)).initialize(otherQx, otherQy, RP_ID_HASH, ORIGIN);

        // Implementation contract cannot even be initialized if caller pretends to be factory
        VmAddress.vm.prank(address(factory));
        VmAddress.vm.expectRevert(LighthouseWallet.AlreadyInitialized.selector);
        LighthouseWallet(payable(impl)).initialize(otherQx, otherQy, RP_ID_HASH, ORIGIN);

        // Existing clone cannot be reinitialized by attacker or factory
        VmAddress.vm.expectRevert(LighthouseWallet.UnauthorizedInitializer.selector);
        wallet.initialize(otherQx, otherQy, RP_ID_HASH, ORIGIN);

        VmAddress.vm.prank(address(factory));
        VmAddress.vm.expectRevert(LighthouseWallet.AlreadyInitialized.selector);
        wallet.initialize(otherQx, otherQy, RP_ID_HASH, ORIGIN);
    }

    function testCreateWalletRejectsInvalidInputs() public {
        VmAddress.vm.expectRevert(LighthouseWalletFactory.InvalidPublicKey.selector);
        factory.createWallet(bytes32(uint256(1)), bytes32(uint256(1)), RP_ID_HASH, ORIGIN, USER_SALT);

        VmAddress.vm.expectRevert(LighthouseWalletFactory.InvalidRpIdHash.selector);
        factory.createWallet(ownerQx, ownerQy, bytes32(0), ORIGIN, USER_SALT);

        VmAddress.vm.expectRevert(LighthouseWalletFactory.InvalidOrigin.selector);
        factory.createWallet(ownerQx, ownerQy, RP_ID_HASH, "", USER_SALT);
    }

    function testExecuteNativeTransferViaUnprivilegedRelayer() public {
        LighthouseWallet.OwnerOperation memory op = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.NATIVE_TRANSFER,
            target: RECIPIENT,
            recipient: address(0),
            value: 1.5 ether,
            data: "",
            nonce: 0,
            deadline: uint64(block.timestamp + 300),
            allowedRelayer: address(0)
        });
        WebAuthnAssertion memory assertion = _signOp(wallet, op, OWNER_PK);

        uint256 beforeBal = RECIPIENT.balance;
        VmAddress.vm.prank(RELAYER);
        wallet.executeWithPasskey(op, assertion);

        require(RECIPIENT.balance == beforeBal + 1.5 ether, "native transfer failed");
        require(wallet.nonce() == 1, "nonce must increment");
    }

    function testExecuteErc20TransfersStandardAndNonStandard() public {
        LighthouseWallet.OwnerOperation memory op1 = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.ERC20_TRANSFER,
            target: address(token),
            recipient: RECIPIENT,
            value: 250e6,
            data: "",
            nonce: 0,
            deadline: uint64(block.timestamp + 300),
            allowedRelayer: RELAYER
        });
        WebAuthnAssertion memory a1 = _signOp(wallet, op1, OWNER_PK);

        VmAddress.vm.prank(RELAYER);
        wallet.executeWithPasskey(op1, a1);
        require(token.balanceOf(RECIPIENT) == 250e6, "standard ERC20 transfer failed");

        LighthouseWallet.OwnerOperation memory op2 = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.ERC20_TRANSFER,
            target: address(nonStdToken),
            recipient: RECIPIENT,
            value: 100e6,
            data: "",
            nonce: 1,
            deadline: uint64(block.timestamp + 300),
            allowedRelayer: RELAYER
        });
        WebAuthnAssertion memory a2 = _signOp(wallet, op2, OWNER_PK);

        VmAddress.vm.prank(RELAYER);
        wallet.executeWithPasskey(op2, a2);
        require(nonStdToken.balanceOf(RECIPIENT) == 100e6, "non-standard ERC20 transfer failed");
        require(wallet.nonce() == 2, "nonce must be 2");
    }

    function testExecuteContractCallWithValueAndReturnData() public {
        LighthouseWallet.OwnerOperation memory op = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.CONTRACT_CALL,
            target: address(target),
            recipient: address(0),
            value: 0.25 ether,
            data: abi.encodeCall(MockTarget.setValue, (42)),
            nonce: 0,
            deadline: uint64(block.timestamp + 300),
            allowedRelayer: address(0)
        });
        WebAuthnAssertion memory assertion = _signOp(wallet, op, OWNER_PK);

        VmAddress.vm.prank(RELAYER);
        bytes memory ret = wallet.executeWithPasskey(op, assertion);

        bytes32 expectedRet = keccak256(abi.encode(uint256(42), address(wallet), uint256(0.25 ether)));
        require(abi.decode(ret, (bytes32)) == expectedRet, "unexpected return data");
        require(target.storedValue() == 42, "target state not updated");
        require(target.lastCaller() == address(wallet), "wallet must be caller");
        require(target.lastValue() == 0.25 ether, "value not forwarded");
    }

    function testRejectsUnauthorizedRelayerAndRelayerTampering() public {
        LighthouseWallet.OwnerOperation memory op = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.NATIVE_TRANSFER,
            target: RECIPIENT,
            recipient: address(0),
            value: 1 ether,
            data: "",
            nonce: 0,
            deadline: uint64(block.timestamp + 300),
            allowedRelayer: RELAYER
        });
        WebAuthnAssertion memory assertion = _signOp(wallet, op, OWNER_PK);

        // Wrong relayer fails
        VmAddress.vm.prank(address(0xBAD));
        VmAddress.vm.expectRevert(LighthouseWallet.UnauthorizedRelayer.selector);
        wallet.executeWithPasskey(op, assertion);

        // Relayer mutating value or target fails signature verification
        LighthouseWallet.OwnerOperation memory tampered = op;
        tampered.value = 5 ether;
        VmAddress.vm.prank(RELAYER);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidPasskeyAssertion.selector);
        wallet.executeWithPasskey(tampered, assertion);

        tampered = op;
        tampered.target = RELAYER;
        VmAddress.vm.prank(RELAYER);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidPasskeyAssertion.selector);
        wallet.executeWithPasskey(tampered, assertion);
    }

    function testRejectsWrongChainAndCrossWalletReplay() public {
        LighthouseWallet.OwnerOperation memory op = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.NATIVE_TRANSFER,
            target: RECIPIENT,
            recipient: address(0),
            value: 1 ether,
            data: "",
            nonce: 0,
            deadline: uint64(block.timestamp + 300),
            allowedRelayer: address(0)
        });
        WebAuthnAssertion memory assertion = _signOp(wallet, op, OWNER_PK);

        // Wrong chain ID invalidates assertion
        VmAddress.vm.chainId(1);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidPasskeyAssertion.selector);
        wallet.executeWithPasskey(op, assertion);
        VmAddress.vm.chainId(688689);

        // Cross-wallet replay: same owner key, second wallet, assertion signed for wallet #1
        LighthouseWallet wallet2 = LighthouseWallet(
            payable(
                factory.createWallet(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, keccak256("second-wallet"))
            )
        );
        VmAddress.vm.deal(address(wallet2), 5 ether);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidPasskeyAssertion.selector);
        wallet2.executeWithPasskey(op, assertion);
    }

    function testRejectsReplayWrongNonceAndExpiry() public {
        LighthouseWallet.OwnerOperation memory op = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.NATIVE_TRANSFER,
            target: RECIPIENT,
            recipient: address(0),
            value: 0.5 ether,
            data: "",
            nonce: 0,
            deadline: uint64(block.timestamp + 60),
            allowedRelayer: address(0)
        });
        WebAuthnAssertion memory assertion = _signOp(wallet, op, OWNER_PK);

        wallet.executeWithPasskey(op, assertion);

        // Same-wallet replay fails on nonce
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidNonce.selector);
        wallet.executeWithPasskey(op, assertion);

        // Wrong future nonce fails
        op.nonce = 2;
        WebAuthnAssertion memory futureSig = _signOp(wallet, op, OWNER_PK);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidNonce.selector);
        wallet.executeWithPasskey(op, futureSig);

        // Expired deadline fails
        op.nonce = 1;
        WebAuthnAssertion memory expirySig = _signOp(wallet, op, OWNER_PK);
        VmAddress.vm.warp(block.timestamp + 61);
        VmAddress.vm.expectRevert(LighthouseWallet.OperationExpired.selector);
        wallet.executeWithPasskey(op, expirySig);

        // Zero deadline fails
        op.deadline = 0;
        WebAuthnAssertion memory zeroDeadlineSig = _signOp(wallet, op, OWNER_PK);
        VmAddress.vm.expectRevert(LighthouseWallet.OperationExpired.selector);
        wallet.executeWithPasskey(op, zeroDeadlineSig);
    }

    function testRejectsWrongOwnerKeySelfCallAndBadShapes() public {
        LighthouseWallet.OwnerOperation memory op = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.NATIVE_TRANSFER,
            target: RECIPIENT,
            recipient: address(0),
            value: 0.1 ether,
            data: "",
            nonce: 0,
            deadline: uint64(block.timestamp + 60),
            allowedRelayer: address(0)
        });
        // Signed with OTHER_PK instead of OWNER_PK
        WebAuthnAssertion memory wrongOwnerSig = _signOp(wallet, op, OTHER_PK);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidPasskeyAssertion.selector);
        wallet.executeWithPasskey(op, wrongOwnerSig);

        // Self-call blocked
        LighthouseWallet.OwnerOperation memory selfOp = op;
        selfOp.kind = LighthouseWallet.OperationKind.CONTRACT_CALL;
        selfOp.target = address(wallet);
        selfOp.data = abi.encodeCall(LighthouseWallet.initialize, (otherQx, otherQy, RP_ID_HASH, ORIGIN));
        WebAuthnAssertion memory selfSig = _signOp(wallet, selfOp, OWNER_PK);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidOperation.selector);
        wallet.executeWithPasskey(selfOp, selfSig);

        // ERC20 transfer with zero recipient blocked
        LighthouseWallet.OwnerOperation memory badErc20 = op;
        badErc20.kind = LighthouseWallet.OperationKind.ERC20_TRANSFER;
        badErc20.target = address(token);
        badErc20.recipient = address(0);
        WebAuthnAssertion memory badErc20Sig = _signOp(wallet, badErc20, OWNER_PK);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidOperation.selector);
        wallet.executeWithPasskey(badErc20, badErc20Sig);
    }

    function testRejectsReentrancyAttack() public {
        ReentrantAttacker attacker = new ReentrantAttacker(wallet);

        // Sign nested op for nonce 1 (attacker hopes nonce hasn't incremented or guard isn't active)
        LighthouseWallet.OwnerOperation memory nestedOp = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.NATIVE_TRANSFER,
            target: address(0xDEAD),
            recipient: address(0),
            value: 1 ether,
            data: "",
            nonce: 1,
            deadline: uint64(block.timestamp + 300),
            allowedRelayer: address(0)
        });
        WebAuthnAssertion memory nestedSig = _signOp(wallet, nestedOp, OWNER_PK);
        attacker.arm(nestedOp, nestedSig);

        LighthouseWallet.OwnerOperation memory outerOp = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.NATIVE_TRANSFER,
            target: address(attacker),
            recipient: address(0),
            value: 1 ether,
            data: "",
            nonce: 0,
            deadline: uint64(block.timestamp + 300),
            allowedRelayer: address(0)
        });
        WebAuthnAssertion memory outerSig = _signOp(wallet, outerOp, OWNER_PK);

        wallet.executeWithPasskey(outerOp, outerSig);
        require(attacker.attemptedReentry(), "attacker receive() did not run");
        require(attacker.reentryReverted(), "reentrant executeWithPasskey must revert");
        require(address(0xDEAD).balance == 0, "reentrant transfer must not succeed");
        require(wallet.nonce() == 1, "nonce must only increment once");
    }

    function testFuzzDeterministicAddress(bytes32 userSalt) public view {
        address p1 = factory.predictWalletAddress(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, userSalt);
        address p2 = factory.predictWalletAddress(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, userSalt);
        require(p1 == p2 && p1 != address(0), "deterministic prediction failed");
    }

    function testFuzzNativeTransfer(uint96 amount) public {
        VmAddress.vm.assume(amount > 0 && amount <= 10 ether);
        LighthouseWallet.OwnerOperation memory op = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.NATIVE_TRANSFER,
            target: RECIPIENT,
            recipient: address(0),
            value: amount,
            data: "",
            nonce: 0,
            deadline: uint64(block.timestamp + 300),
            allowedRelayer: address(0)
        });
        WebAuthnAssertion memory assertion = _signOp(wallet, op, OWNER_PK);

        uint256 beforeBal = RECIPIENT.balance;
        wallet.executeWithPasskey(op, assertion);
        require(RECIPIENT.balance == beforeBal + amount, "fuzz native transfer mismatch");
    }
}

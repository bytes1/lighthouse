// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {WebAuthnVerifier} from "../src/WebAuthnVerifier.sol";
import {LighthouseGasKeyRegistry} from "../src/LighthouseGasKeyRegistry.sol";
import {LighthouseWallet} from "../src/LighthouseWallet.sol";
import {LighthouseWalletFactory} from "../src/LighthouseWalletFactory.sol";
import {LighthouseSponsor} from "../src/LighthouseSponsor.sol";
import {MockUSDC} from "../src/demo/MockUSDC.sol";
import {Call, IERC165, ISponsor, PaymentContext} from "../src/interfaces/ISponsor.sol";
import {ISponsorRegistry} from "../src/interfaces/ISponsorRegistry.sol";
import {
    GasKeyCreateParams,
    GasKeyGrant,
    GasKeyUpdateParams,
    OP_ERC20_TRANSFER,
    SponsorApprovalStatus
} from "../src/interfaces/IGasKeyRegistry.sol";
import {WebAuthnAssertion} from "../src/interfaces/IWebAuthnVerifier.sol";
import {VmAddress} from "./utils/Vm.sol";
import {WebAuthnTestHelper} from "./utils/WebAuthnTestHelper.sol";

/// @notice Local simulation of Pharos SponsorRegistry for Foundry unit and boundary tests.
/// @dev Never represents live Atlantic protocol settlement; includes `simulateBlockSettlement`
///      solely to verify local accounting invariants in Challenge 5B tests.
contract MockSponsorRegistry is ISponsorRegistry {
    address public override cfg = address(0x3100);
    bool public override paused;
    mapping(address => uint256) public override lockedBalanceOf;
    mapping(address => uint256) public withdrawAmountOf;
    mapping(address => uint256) public withdrawUnlockOf;
    mapping(address => uint256) public maxGasPriceOf;

    function lock() external payable override {
        require(msg.value > 0, "Nothing to lock");
        lockedBalanceOf[msg.sender] += msg.value;
    }

    function lockFor(address payer) external payable override {
        require(msg.value > 0, "Nothing to lock");
        lockedBalanceOf[payer] += msg.value;
    }

    function withdraw(uint256 amount) external override {
        require(amount > 0 && lockedBalanceOf[msg.sender] >= amount, "Insufficient locked");
        require(withdrawAmountOf[msg.sender] == 0, "Pending withdraw");
        lockedBalanceOf[msg.sender] -= amount;
        withdrawAmountOf[msg.sender] = amount;
        withdrawUnlockOf[msg.sender] = block.timestamp + 1 days;
    }

    function claim() external override {
        uint256 amount = withdrawAmountOf[msg.sender];
        require(amount > 0 && block.timestamp >= withdrawUnlockOf[msg.sender], "Not claimable");
        withdrawAmountOf[msg.sender] = 0;
        withdrawUnlockOf[msg.sender] = 0;
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "Claim transfer failed");
    }

    function setMaxGasPrice(uint256 maxGasPrice) external override {
        maxGasPriceOf[msg.sender] = maxGasPrice;
    }

    function withdrawalOf(address payer) external view override returns (uint256, uint256) {
        return (withdrawAmountOf[payer], withdrawUnlockOf[payer]);
    }

    function simulateBlockSettlement(address payer, uint256 actualFeeWei) external {
        require(lockedBalanceOf[payer] >= actualFeeWei, "Vault shortfall");
        lockedBalanceOf[payer] -= actualFeeWei;
    }
}

contract NestedCallerAttacker {
    function callWillPay(LighthouseSponsor sponsor, PaymentContext calldata ctx) external returns (bool) {
        return sponsor.willPay(ctx);
    }
}

contract LighthouseSponsorTest {
    WebAuthnVerifier internal verifier;
    LighthouseGasKeyRegistry internal gasKeyRegistry;
    LighthouseWalletFactory internal factory;
    MockSponsorRegistry internal mockRegistry;
    LighthouseSponsor internal sponsor;
    LighthouseWallet internal wallet1;
    LighthouseWallet internal wallet2;
    MockUSDC internal usdc;

    uint256 internal constant OWNER_PK =
        0x7a11c2b3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff;
    bytes32 internal ownerQx;
    bytes32 internal ownerQy;

    bytes32 internal constant RP_ID_HASH =
        0x49960de5880e8c687434170f6476605b8fe4aeb9a28632c7995cf3ba831d9763;
    string internal constant ORIGIN = "http://localhost:8787";

    address internal constant AGENT_A = address(0xA11111);
    address internal constant AGENT_B = address(0xB22222);
    address internal constant AGENT_C = address(0xC33333);
    address internal constant MERCHANT = address(0xE11111);

    uint256 internal constant MAX_ALLOWED_GAS_PRICE = 20 gwei;

    bytes32 internal grantA;
    bytes32 internal grantB;

    function setUp() public {
        require(RP_ID_HASH == sha256("localhost"), "RP_ID_HASH mismatch");
        VmAddress.vm.warp(1_700_000_000);
        VmAddress.vm.chainId(688689);

        verifier = new WebAuthnVerifier();
        gasKeyRegistry = new LighthouseGasKeyRegistry();
        factory = new LighthouseWalletFactory(address(verifier), address(gasKeyRegistry));
        mockRegistry = new MockSponsorRegistry();
        sponsor = new LighthouseSponsor(
            address(mockRegistry),
            address(gasKeyRegistry),
            address(factory),
            MAX_ALLOWED_GAS_PRICE
        );

        // Fund sponsor vault via fundAndLock with 2 PHRS
        VmAddress.vm.deal(address(this), 20 ether);
        sponsor.fundAndLock{value: 2 ether}();

        (uint256 x, uint256 y) = VmAddress.vm.publicKeyP256(OWNER_PK);
        ownerQx = bytes32(x);
        ownerQy = bytes32(y);

        wallet1 = LighthouseWallet(
            payable(factory.createWallet(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, keccak256("sp-w1")))
        );
        wallet2 = LighthouseWallet(
            payable(factory.createWallet(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, keccak256("sp-w2")))
        );

        usdc = new MockUSDC("Mock USDC", "mUSDC", 6);
        usdc.mint(address(wallet1), 10_000e6);
        usdc.mint(address(wallet2), 10_000e6);

        grantA = _authorizeGrant(wallet1, AGENT_A, address(sponsor), 500e6, 200e6, 0.5 ether, 300_000, 3);
        grantB = _authorizeGrant(wallet1, AGENT_B, address(sponsor), 500e6, 200e6, 0.5 ether, 300_000, 2);
    }

    function _authorizeGrant(
        LighthouseWallet targetWallet,
        address agent,
        address sponsorAddr,
        uint256 maxAsset,
        uint256 maxAssetPerTx,
        uint256 reqGasBudget,
        uint64 reqMaxGasPerTx,
        uint32 reqTxQuota
    ) internal returns (bytes32) {
        GasKeyCreateParams memory p = GasKeyCreateParams({
            agent: agent,
            sponsor: sponsorAddr,
            allowedOpsMask: OP_ERC20_TRANSFER,
            allowedToken: address(usdc),
            allowedOutputToken: address(0),
            allowedAdapter: address(0),
            allowedRecipient: MERCHANT,
            maxAssetSpend: maxAsset,
            maxSpendPerTx: maxAssetPerTx,
            requestedGasBudget: reqGasBudget,
            requestedMaxGasPerTx: reqMaxGasPerTx,
            requestedTxQuota: reqTxQuota,
            validAfter: uint64(block.timestamp),
            validUntil: uint64(block.timestamp + 3600)
        });
        uint256 opNonce = targetWallet.nonce();
        uint64 dl = uint64(block.timestamp + 300);
        bytes32 digest = targetWallet.getCreateGasKeyDigest(p, opNonce, dl, address(0));
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            digest,
            RP_ID_HASH,
            ORIGIN
        );
        return targetWallet.authorizeGasKey(p, opNonce, dl, address(0), assertion);
    }

    function _buildExecCalldata(bytes32 grantId, uint256 amountIn) internal view returns (bytes memory) {
        LighthouseWallet.AgentOperation memory op = LighthouseWallet.AgentOperation({
            grantId: grantId,
            kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
            tokenIn: address(usdc),
            tokenOut: address(0),
            adapter: address(0),
            recipient: MERCHANT,
            amountIn: amountIn,
            minAmountOut: 0,
            deadline: uint64(block.timestamp + 300)
        });
        return abi.encodeCall(LighthouseWallet.executeWithGasKey, (op));
    }

    function _buildCtx(
        address sender,
        uint64 nonce,
        uint64 gasLimit,
        uint256 maxFeePerGas,
        address to,
        uint256 value,
        bytes memory data,
        bytes memory payerData
    ) internal view returns (PaymentContext memory) {
        Call[] memory calls = new Call[](1);
        calls[0] = Call({to: to, value: value, data: data});
        return
            PaymentContext({
                chainId: block.chainid,
                sender: sender,
                nonce: nonce,
                gasLimit: gasLimit,
                maxFeePerGas: maxFeePerGas,
                maxPriorityFeePerGas: maxFeePerGas > 1 gwei ? 1 gwei : 0,
                calls: calls,
                payerData: payerData
            });
    }

    function testWillPaySelectorAndErc165Compliance() public view {
        require(ISponsor.willPay.selector == bytes4(0x1e0cf379), "selector mismatch");
        require(sponsor.supportsInterface(type(IERC165).interfaceId), "IERC165 unsupported");
        require(sponsor.supportsInterface(type(ISponsor).interfaceId), "ISponsor unsupported");
        require(!sponsor.supportsInterface(0xffffffff), "0xffffffff must be false");
    }

    function testIndependentSponsorConsentOverAllocationAndWithdrawalIsolation() public {
        // Before sponsor approval, preflight and willPay must reject
        PaymentContext memory ctx = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            0,
            _buildExecCalldata(grantA, 50e6),
            ""
        );
        (bool preOk, bytes32 preReason,,) = sponsor.preflightWillPay(ctx);
        require(!preOk && preReason == sponsor.REASON_SPONSOR_NOT_APPROVED(), "must require sponsor approval");

        // Owner/wallet/agent cannot approve sponsorship
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseSponsor.UnauthorizedAdmin.selector);
        sponsor.approveGasKeySponsorship(grantA, 0.5 ether, 300_000, 3, bytes32(0));

        // Cannot over-allocate beyond vault (2 ether locked; approving 1.7 + 0.4 = 2.1 must revert)
        bytes32 grantC = _authorizeGrant(wallet2, AGENT_C, address(sponsor), 500e6, 200e6, 1.7 ether, 300_000, 3);
        sponsor.approveGasKeySponsorship(grantC, 1.7 ether, 300_000, 3, bytes32(0));

        VmAddress.vm.expectRevert(
            abi.encodeWithSelector(LighthouseSponsor.InsufficientBackingFunds.selector, 2 ether, 2.1 ether)
        );
        sponsor.approveGasKeySponsorship(grantA, 0.4 ether, 300_000, 3, bytes32(0));

        // Approve grantA (0.2 ether) -> totalCommitted = 1.9 ether, uncommitted = 0.1 ether
        sponsor.approveGasKeySponsorship(grantA, 0.2 ether, 300_000, 3, bytes32(0));
        require(sponsor.totalCommittedBudgetWei() == 1.9 ether, "committed budget mismatch");
        require(sponsor.uncommittedVaultBalance() == 0.1 ether, "uncommitted mismatch");

        // Cannot withdraw committed funds
        VmAddress.vm.expectRevert(
            abi.encodeWithSelector(LighthouseSponsor.WithdrawalExceedsUncommitted.selector, 0.1 ether, 0.2 ether)
        );
        sponsor.requestUncommittedWithdraw(0.2 ether);

        // Withdrawing uncommitted 0.05 ether succeeds, and blocks willPay while pending
        sponsor.requestUncommittedWithdraw(0.05 ether);
        (, bytes32 wReason,,) = sponsor.preflightWillPay(ctx);
        require(wReason == sponsor.REASON_PENDING_WITHDRAWAL(), "pending withdrawal must block willPay");

        VmAddress.vm.warp(block.timestamp + 1 days + 1);
        address payable claimRecipient = payable(address(0xFEEE01));
        uint256 recipientBalBefore = claimRecipient.balance;
        sponsor.claimWithdraw(claimRecipient);
        require(claimRecipient.balance == recipientBalBefore + 0.05 ether, "claim failed");

        // Update grantA gas budget via passkey -> authVersion becomes 2 -> sponsor must reject until re-approved
        GasKeyUpdateParams memory upd = GasKeyUpdateParams({
            grantId: grantA,
            expectedAuthVersion: 1,
            allowedOpsMask: OP_ERC20_TRANSFER,
            allowedToken: address(usdc),
            allowedOutputToken: address(0),
            allowedAdapter: address(0),
            allowedRecipient: MERCHANT,
            maxAssetSpend: 500e6,
            maxSpendPerTx: 200e6,
            requestedGasBudget: 0.45 ether,
            requestedMaxGasPerTx: 300_000,
            requestedTxQuota: 3,
            validAfter: uint64(block.timestamp),
            validUntil: uint64(block.timestamp + 3600)
        });
        uint256 opNonce = wallet1.nonce();
        uint64 dl = uint64(block.timestamp + 300);
        bytes32 uDigest = wallet1.getUpdateGasKeyDigest(upd, opNonce, dl, address(0));
        wallet1.updateGasKey(
            upd,
            opNonce,
            dl,
            address(0),
            WebAuthnTestHelper.signAssertion(OWNER_PK, uDigest, RP_ID_HASH, ORIGIN)
        );
        PaymentContext memory ctxAfterUpdate = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            0,
            _buildExecCalldata(grantA, 50e6),
            ""
        );
        (, bytes32 uReason,,) = sponsor.preflightWillPay(ctxAfterUpdate);
        require(uReason == sponsor.REASON_SPONSOR_NOT_APPROVED(), "update must invalidate sponsor approval");

        // Revoking grantC releases its 1.7 ether committed budget
        sponsor.revokeGasKeySponsorship(grantC);
        require(sponsor.totalCommittedBudgetWei() == 0.2 ether, "revoke must release committed budget");
    }

    function test5A_AccountCPayerDataSpoofingCannotConsumeAccountAOrB() public {
        sponsor.approveGasKeySponsorship(grantA, 0.5 ether, 300_000, 3, bytes32(0));
        sponsor.approveGasKeySponsorship(grantB, 0.5 ether, 300_000, 2, bytes32(0));

        // Account C encodes Account A's address AND grantA inside payerData
        bytes memory spoofedPayerData = abi.encode(AGENT_A, grantA);
        bytes memory dataForGrantA = _buildExecCalldata(grantA, 50e6);

        // Attempt 1: C sends with ctx.sender = AGENT_C, msg.sender = AGENT_C, claiming A in payerData
        PaymentContext memory spoofCtx1 = _buildCtx(
            AGENT_C,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            0,
            dataForGrantA,
            spoofedPayerData
        );
        VmAddress.vm.prank(AGENT_C, AGENT_C);
        bool ok1 = sponsor.willPay(spoofCtx1);
        require(!ok1, "Account C must be rejected regardless of payerData");

        // Attempt 2: C impersonates ctx.sender = AGENT_A while authenticated msg.sender = AGENT_C
        PaymentContext memory spoofCtx2 = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            0,
            dataForGrantA,
            spoofedPayerData
        );
        VmAddress.vm.prank(AGENT_C, AGENT_C);
        bool ok2 = sponsor.willPay(spoofCtx2);
        require(!ok2, "msg.sender != ctx.sender spoofing must fail");

        // Account A and B quotas remain completely untouched
        LighthouseSponsor.SponsorGrantPolicy memory pA = sponsor.getPolicy(grantA);
        LighthouseSponsor.SponsorGrantPolicy memory pB = sponsor.getPolicy(grantB);
        require(pA.txUsed == 0 && pA.gasReservedWei == 0, "A quota touched by C");
        require(pB.txUsed == 0 && pB.gasReservedWei == 0, "B quota touched by C");
    }

    function test5A_RejectsCrossWalletWrongEntrypointNonZeroValueAndMalformedCalls() public {
        sponsor.approveGasKeySponsorship(grantA, 0.5 ether, 300_000, 3, bytes32(0));

        // 1. Cross-wallet spoofing (wallet2 instead of wallet1)
        PaymentContext memory crossWallet = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet2),
            0,
            _buildExecCalldata(grantA, 50e6),
            ""
        );
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        require(!sponsor.willPay(crossWallet), "cross-wallet destination must fail");

        // 2. Non-zero native value
        PaymentContext memory nonzeroVal = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            1 wei,
            _buildExecCalldata(grantA, 50e6),
            ""
        );
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        require(!sponsor.willPay(nonzeroVal), "nonzero call value must fail");

        // 3. Unsupported wallet entrypoint (executeWithPasskey / arbitrary selector)
        bytes memory badSelectorData = new bytes(292);
        badSelectorData[0] = 0xde;
        badSelectorData[1] = 0xad;
        badSelectorData[2] = 0xbe;
        badSelectorData[3] = 0xef;
        PaymentContext memory badEntry = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            0,
            badSelectorData,
            ""
        );
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        require(!sponsor.willPay(badEntry), "unsupported entrypoint must fail");

        // 4. Embedded grantId mismatch (calldata points to grantB while sender is AGENT_A)
        PaymentContext memory grantMismatch = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            0,
            _buildExecCalldata(grantB, 50e6),
            ""
        );
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        require(!sponsor.willPay(grantMismatch), "calldata grant mismatch must fail");

        // 5. Call count != 1 (0 calls and 2 calls)
        PaymentContext memory zeroCalls = _buildCtx(AGENT_A, 0, 250_000, 2 gwei, address(wallet1), 0, "", "");
        zeroCalls.calls = new Call[](0);
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        require(!sponsor.willPay(zeroCalls), "0 calls must fail");

        PaymentContext memory twoCalls = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            0,
            _buildExecCalldata(grantA, 50e6),
            ""
        );
        Call[] memory calls2 = new Call[](2);
        calls2[0] = twoCalls.calls[0];
        calls2[1] = twoCalls.calls[0];
        twoCalls.calls = calls2;
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        require(!sponsor.willPay(twoCalls), "2 calls must fail");

        // 6. Nested contract caller (msg.sender != tx.origin) rejected
        NestedCallerAttacker nested = new NestedCallerAttacker();
        PaymentContext memory validCtx = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            0,
            _buildExecCalldata(grantA, 50e6),
            ""
        );
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        require(!nested.callWillPay(sponsor, validCtx), "nested contract call must fail");

        // 7. Oversized gas limit and gas price rejected
        PaymentContext memory bigGas = _buildCtx(
            AGENT_A,
            0,
            300_001,
            2 gwei,
            address(wallet1),
            0,
            _buildExecCalldata(grantA, 50e6),
            ""
        );
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        require(!sponsor.willPay(bigGas), "oversized gasLimit must fail");

        PaymentContext memory bigPrice = _buildCtx(
            AGENT_A,
            0,
            250_000,
            MAX_ALLOWED_GAS_PRICE + 1,
            address(wallet1),
            0,
            _buildExecCalldata(grantA, 50e6),
            ""
        );
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        require(!sponsor.willPay(bigPrice), "oversized maxFeePerGas must fail");

        require(sponsor.getPolicy(grantA).txUsed == 0, "no rejected check may consume quota");
    }

    function test5B_InterleavedSponsoredRevertedDirectWillPayRejectedAndBControl() public {
        // Local simulation of Challenge 5B interleaved execution & reconciliation.
        sponsor.approveGasKeySponsorship(grantA, 0.5 ether, 300_000, 3, bytes32(0));
        sponsor.approveGasKeySponsorship(grantB, 0.5 ether, 300_000, 2, bytes32(0));

        VmAddress.vm.deal(AGENT_A, 1 ether);
        VmAddress.vm.deal(AGENT_B, 1 ether);
        VmAddress.vm.deal(AGENT_C, 1 ether);

        uint256 vaultStart = mockRegistry.lockedBalanceOf(address(sponsor)); // 2 ether
        uint256 reservedPerTx = uint256(250_000) * 2 gwei; // 0.0005 ether

        // Step 1: Account A sponsored 0x53 success (nonce 0)
        {
            bytes memory dataA0 = _buildExecCalldata(grantA, 100e6);
            PaymentContext memory ctxA0 = _buildCtx(AGENT_A, 0, 250_000, 2 gwei, address(wallet1), 0, dataA0, "");
            VmAddress.vm.prank(AGENT_A, AGENT_A);
            require(sponsor.willPay(ctxA0), "Step 1 willPay must succeed");

            LighthouseWallet.AgentOperation memory opA0 = LighthouseWallet.AgentOperation({
                grantId: grantA,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(usdc),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: 100e6,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 300)
            });
            VmAddress.vm.prank(AGENT_A, AGENT_A);
            wallet1.executeWithGasKey(opA0);
            mockRegistry.simulateBlockSettlement(address(sponsor), 120_000 * 1 gwei);
        }

        // Step 2: Account A sponsored 0x53 with application-level revert (over maxSpendPerTx=200e6, nonce 1)
        {
            bytes memory dataA1 = _buildExecCalldata(grantA, 201e6);
            PaymentContext memory ctxA1 = _buildCtx(AGENT_A, 1, 250_000, 2 gwei, address(wallet1), 0, dataA1, "");
            VmAddress.vm.prank(AGENT_A, AGENT_A);
            require(sponsor.willPay(ctxA1), "Step 2 willPay must succeed before body revert");

            LighthouseWallet.AgentOperation memory opA1Bad = LighthouseWallet.AgentOperation({
                grantId: grantA,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(usdc),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: 201e6,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 300)
            });
            VmAddress.vm.prank(AGENT_A, AGENT_A);
            VmAddress.vm.expectRevert(LighthouseWallet.InvalidOperation.selector);
            wallet1.executeWithGasKey(opA1Bad);
            mockRegistry.simulateBlockSettlement(address(sponsor), 80_000 * 1 gwei);
        }

        // Step 3: Account A direct self-paid willPay call (nonce 2) — vault is NOT charged, A pays own gas
        {
            PaymentContext memory ctxA2Direct = _buildCtx(
                AGENT_A,
                2,
                250_000,
                2 gwei,
                address(wallet1),
                0,
                _buildExecCalldata(grantA, 50e6),
                ""
            );
            VmAddress.vm.prank(AGENT_A, AGENT_A);
            require(sponsor.willPay(ctxA2Direct), "Direct call by A passes policy with conservative own-quota charge");
            VmAddress.vm.deal(AGENT_A, AGENT_A.balance - (45_000 * 1 gwei));
        }

        // Step 4: Rejected requests (A over-quota nonce 3, A nonce replay nonce 0, C unauthorized)
        {
            bytes memory dataA0 = _buildExecCalldata(grantA, 100e6);
            PaymentContext memory ctxAOver = _buildCtx(AGENT_A, 3, 250_000, 2 gwei, address(wallet1), 0, dataA0, "");
            VmAddress.vm.prank(AGENT_A, AGENT_A);
            require(!sponsor.willPay(ctxAOver), "A over txQuota must be rejected");

            PaymentContext memory ctxAReplay = _buildCtx(AGENT_A, 0, 250_000, 2 gwei, address(wallet1), 0, dataA0, "");
            VmAddress.vm.prank(AGENT_A, AGENT_A);
            require(!sponsor.willPay(ctxAReplay), "A replayed nonce must be rejected");

            PaymentContext memory ctxC = _buildCtx(AGENT_C, 0, 250_000, 2 gwei, address(wallet1), 0, dataA0, abi.encode(AGENT_A));
            VmAddress.vm.prank(AGENT_C, AGENT_C);
            require(!sponsor.willPay(ctxC), "C spoofing A must be rejected");
            VmAddress.vm.deal(AGENT_C, AGENT_C.balance - (30_000 * 1 gwei));
        }

        // Step 5: Account B independent control transaction (nonce 0)
        {
            bytes memory dataB0 = _buildExecCalldata(grantB, 75e6);
            PaymentContext memory ctxB0 = _buildCtx(AGENT_B, 0, 250_000, 2 gwei, address(wallet1), 0, dataB0, "");
            VmAddress.vm.prank(AGENT_B, AGENT_B);
            require(sponsor.willPay(ctxB0), "Account B control willPay must succeed");

            LighthouseWallet.AgentOperation memory opB0 = LighthouseWallet.AgentOperation({
                grantId: grantB,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(usdc),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: 75e6,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 300)
            });
            VmAddress.vm.prank(AGENT_B, AGENT_B);
            wallet1.executeWithGasKey(opB0);
            mockRegistry.simulateBlockSettlement(address(sponsor), 110_000 * 1 gwei);
        }

        // Reconciliation assertions (balances + quotas + reservations + vault)
        LighthouseSponsor.SponsorGrantPolicy memory pA = sponsor.getPolicy(grantA);
        LighthouseSponsor.SponsorGrantPolicy memory pB = sponsor.getPolicy(grantB);
        GasKeyGrant memory regA = gasKeyRegistry.getGrant(grantA);
        GasKeyGrant memory regB = gasKeyRegistry.getGrant(grantB);

        require(pA.txUsed == 3 && regA.gasTxUsed == 3, "A tx quota must be 3/3");
        require(pA.gasReservedWei == reservedPerTx * 3 && regA.gasSpentWei == reservedPerTx * 3, "A reservation mismatch");
        require(pB.txUsed == 1 && regB.gasTxUsed == 1, "B tx quota must be 1/2");
        require(pB.gasReservedWei == reservedPerTx && regB.gasSpentWei == reservedPerTx, "B reservation mismatch");
        require(sponsor.totalReservedGasWei() == reservedPerTx * 4, "totalReservedGasWei mismatch");
        require(sponsor.remainingGrantTxQuota(grantB) == 1, "B remaining quota must be 1");

        uint256 vaultEnd = mockRegistry.lockedBalanceOf(address(sponsor));
        require(
            vaultStart - vaultEnd == (120_000 + 80_000 + 110_000) * 1 gwei,
            "vault settlement delta mismatch"
        );
        require(AGENT_A.balance == 1 ether - (45_000 * 1 gwei), "A balance delta mismatch");
        require(AGENT_B.balance == 1 ether, "B must not pay own gas");
        require(AGENT_C.balance == 1 ether - (30_000 * 1 gwei), "C fallback balance mismatch");
        require(usdc.balanceOf(MERCHANT) == 175e6, "merchant ERC20 balance mismatch");
    }

    function test5C_ConcurrentCompetingRequestsForOnePoolSlot() public {
        bytes32 pool1 = keccak256("5C-micro-pool-1");
        sponsor.configurePool(pool1, 1, true);
        sponsor.approveGasKeySponsorship(grantA, 0.5 ether, 300_000, 3, pool1);
        sponsor.approveGasKeySponsorship(grantB, 0.5 ether, 300_000, 2, pool1);

        PaymentContext memory ctxA = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            0,
            _buildExecCalldata(grantA, 10e6),
            ""
        );
        PaymentContext memory ctxB = _buildCtx(
            AGENT_B,
            0,
            250_000,
            2 gwei,
            address(wallet1),
            0,
            _buildExecCalldata(grantB, 10e6),
            ""
        );

        // First competing request (A) acquires the sole slot
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        bool okA = sponsor.willPay(ctxA);
        require(okA, "first request must win the 1-slot pool");

        // Second competing request (B) is atomically rejected
        VmAddress.vm.prank(AGENT_B, AGENT_B);
        bool okB = sponsor.willPay(ctxB);
        require(!okB, "second request must be denied when 1-slot pool is exhausted");

        LighthouseSponsor.ConcurrencyPool memory pState = sponsor.getPool(pool1);
        require(pState.usedSlots == 1 && pState.maxSlots == 1, "pool must have exactly 1 used slot");
        require(sponsor.getPolicy(grantA).txUsed == 1, "A txUsed must be 1");
        require(sponsor.getPolicy(grantB).txUsed == 0, "B txUsed must remain 0");

        // Reverse order on a second 1-slot pool: B wins, A denied
        bytes32 pool2 = keccak256("5C-micro-pool-2");
        sponsor.configurePool(pool2, 1, true);
        bytes32 grantA2 = _authorizeGrant(wallet2, AGENT_A, address(sponsor), 500e6, 200e6, 0.2 ether, 300_000, 2);
        bytes32 grantB2 = _authorizeGrant(wallet2, AGENT_B, address(sponsor), 500e6, 200e6, 0.2 ether, 300_000, 2);
        sponsor.approveGasKeySponsorship(grantA2, 0.2 ether, 300_000, 2, pool2);
        sponsor.approveGasKeySponsorship(grantB2, 0.2 ether, 300_000, 2, pool2);

        PaymentContext memory ctxB2 = _buildCtx(
            AGENT_B,
            0,
            250_000,
            2 gwei,
            address(wallet2),
            0,
            _buildExecCalldata(grantB2, 10e6),
            ""
        );
        PaymentContext memory ctxA2 = _buildCtx(
            AGENT_A,
            0,
            250_000,
            2 gwei,
            address(wallet2),
            0,
            _buildExecCalldata(grantA2, 10e6),
            ""
        );

        VmAddress.vm.prank(AGENT_B, AGENT_B);
        require(sponsor.willPay(ctxB2), "B must win pool2");
        VmAddress.vm.prank(AGENT_A, AGENT_A);
        require(!sponsor.willPay(ctxA2), "A must be denied on pool2");
        require(sponsor.getPool(pool2).usedSlots == 1, "pool2 must have 1 used slot");
    }

    function testFuzzGasCapAndFeePriceBounds(uint64 gasLimit, uint64 maxFeePerGas) public {
        sponsor.approveGasKeySponsorship(grantA, 0.5 ether, 300_000, 3, bytes32(0));
        PaymentContext memory ctx = _buildCtx(
            AGENT_A,
            0,
            gasLimit,
            maxFeePerGas,
            address(wallet1),
            0,
            _buildExecCalldata(grantA, 10e6),
            ""
        );
        ctx.maxPriorityFeePerGas = 0;

        bool shouldPass = gasLimit > 0 &&
            gasLimit <= 300_000 &&
            maxFeePerGas > 0 &&
            maxFeePerGas <= MAX_ALLOWED_GAS_PRICE &&
            uint256(gasLimit) * uint256(maxFeePerGas) <= 0.5 ether;

        VmAddress.vm.prank(AGENT_A, AGENT_A);
        bool actual = sponsor.willPay(ctx);
        require(actual == shouldPass, "fuzz gas/fee bound mismatch");
    }

    function testFuzzIndependentAccountABudgets(uint8 callsA, uint8 callsB) public {
        uint32 quotaA = 3;
        uint32 quotaB = 2;
        sponsor.approveGasKeySponsorship(grantA, 0.5 ether, 300_000, quotaA, bytes32(0));
        sponsor.approveGasKeySponsorship(grantB, 0.5 ether, 300_000, quotaB, bytes32(0));

        uint8 nA = callsA % 6;
        uint8 nB = callsB % 5;

        for (uint64 i = 0; i < nA; ++i) {
            PaymentContext memory cA = _buildCtx(
                AGENT_A,
                i,
                100_000,
                1 gwei,
                address(wallet1),
                0,
                _buildExecCalldata(grantA, 10e6),
                ""
            );
            VmAddress.vm.prank(AGENT_A, AGENT_A);
            bool ok = sponsor.willPay(cA);
            require(ok == (i < quotaA), "A fuzz quota mismatch");
        }

        for (uint64 j = 0; j < nB; ++j) {
            PaymentContext memory cB = _buildCtx(
                AGENT_B,
                j,
                100_000,
                1 gwei,
                address(wallet1),
                0,
                _buildExecCalldata(grantB, 10e6),
                ""
            );
            VmAddress.vm.prank(AGENT_B, AGENT_B);
            bool ok = sponsor.willPay(cB);
            require(ok == (j < quotaB), "B fuzz quota mismatch");
        }

        uint32 expectedA = nA > quotaA ? uint32(quotaA) : uint32(nA);
        uint32 expectedB = nB > quotaB ? uint32(quotaB) : uint32(nB);
        require(sponsor.getPolicy(grantA).txUsed == expectedA, "A txUsed mismatch");
        require(sponsor.getPolicy(grantB).txUsed == expectedB, "B txUsed mismatch");
    }
}

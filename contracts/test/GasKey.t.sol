// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {WebAuthnVerifier} from "../src/WebAuthnVerifier.sol";
import {LighthouseGasKeyRegistry} from "../src/LighthouseGasKeyRegistry.sol";
import {LighthouseWallet} from "../src/LighthouseWallet.sol";
import {LighthouseWalletFactory} from "../src/LighthouseWalletFactory.sol";
import {DemoSwap} from "../src/demo/DemoSwap.sol";
import {MockUSDC} from "../src/demo/MockUSDC.sol";
import {
    GasKeyCreateParams,
    GasKeyGrant,
    GasKeyUpdateParams,
    OP_APPROVED_SWAP,
    OP_ERC20_TRANSFER,
    SponsorApprovalStatus
} from "../src/interfaces/IGasKeyRegistry.sol";
import {IDemoSwap} from "../src/interfaces/IDemoSwap.sol";
import {WebAuthnAssertion} from "../src/interfaces/IWebAuthnVerifier.sol";
import {VmAddress} from "./utils/Vm.sol";
import {WebAuthnTestHelper} from "./utils/WebAuthnTestHelper.sol";

contract MaliciousOverdrainingToken {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    // Intentionally deducts double the requested amount from sender.
    function transfer(address to, uint256 amount) external returns (bool) {
        uint256 drain = amount * 2;
        require(balanceOf[msg.sender] >= drain, "insufficient");
        balanceOf[msg.sender] -= drain;
        balanceOf[to] += amount;
        return true;
    }
}

contract ReentrantToken {
    mapping(address => uint256) public balanceOf;
    LighthouseWallet public targetWallet;
    LighthouseWallet.AgentOperation public reenterOp;
    address public attackerCaller;
    bool public armed;
    bool public attemptedReentry;
    bool public reentryReverted;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function armReentry(
        LighthouseWallet _wallet,
        address _caller,
        LighthouseWallet.AgentOperation calldata _op
    ) external {
        targetWallet = _wallet;
        attackerCaller = _caller;
        reenterOp = _op;
        armed = true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        require(balanceOf[msg.sender] >= amount, "insufficient");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;

        if (armed && !attemptedReentry) {
            attemptedReentry = true;
            try targetWallet.executeWithGasKey(reenterOp) {
                reentryReverted = false;
            } catch {
                reentryReverted = true;
            }
        }
        return true;
    }
}

contract LyingSwapAdapter is IDemoSwap {
    function quoteExactIn(address, address, uint256 amountIn) external pure returns (uint256) {
        return amountIn;
    }

    // Lies by returning minAmountOut without sending tokenOut to recipient.
    function swapExactTokensForTokens(
        address,
        address,
        uint256,
        uint256 minAmountOut,
        address,
        uint256
    ) external pure returns (uint256) {
        return minAmountOut;
    }
}

contract GasKeyTest {
    WebAuthnVerifier internal verifier;
    LighthouseGasKeyRegistry internal registry;
    LighthouseWalletFactory internal factory;
    LighthouseWallet internal wallet;
    LighthouseWallet internal wallet2;

    MockUSDC internal usdc;
    MockUSDC internal wphrs;
    MockUSDC internal rogueToken;
    DemoSwap internal demoSwap;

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
    address internal constant SPONSOR = address(0x590050);
    address internal constant MERCHANT = address(0xE11111);
    address internal constant RELAYER = address(0xBEEF02);

    function setUp() public {
        require(RP_ID_HASH == sha256("localhost"), "RP_ID_HASH mismatch");
        VmAddress.vm.warp(1_700_000_000);
        VmAddress.vm.chainId(688689);

        verifier = new WebAuthnVerifier();
        registry = new LighthouseGasKeyRegistry();
        factory = new LighthouseWalletFactory(address(verifier), address(registry));

        (uint256 x, uint256 y) = VmAddress.vm.publicKeyP256(OWNER_PK);
        ownerQx = bytes32(x);
        ownerQy = bytes32(y);

        wallet = LighthouseWallet(
            payable(
                factory.createWallet(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, keccak256("gaskey-w1"))
            )
        );
        wallet2 = LighthouseWallet(
            payable(
                factory.createWallet(ownerQx, ownerQy, RP_ID_HASH, ORIGIN, keccak256("gaskey-w2"))
            )
        );

        usdc = new MockUSDC("Mock USDC", "mUSDC", 6);
        wphrs = new MockUSDC("Mock WPHRS", "mWPHRS", 18);
        rogueToken = new MockUSDC("Rogue", "RGE", 6);

        usdc.mint(address(wallet), 10_000e6);
        usdc.mint(address(wallet2), 5_000e6);
        rogueToken.mint(address(wallet), 5_000e6);

        demoSwap = new DemoSwap();
        // 1 mUSDC (1e6) -> 0.5 mWPHRS (5e17): rateE18 = 5e29
        demoSwap.setRate(address(usdc), address(wphrs), 5e29);
        wphrs.mint(address(demoSwap), 1_000_000e18);
        usdc.mint(address(demoSwap), 1_000_000e6);
    }

    function _defaultCreateParams(
        address agent,
        uint256 maxTotal,
        uint256 maxPerTx
    ) internal view returns (GasKeyCreateParams memory) {
        return
            GasKeyCreateParams({
                agent: agent,
                sponsor: SPONSOR,
                allowedOpsMask: OP_ERC20_TRANSFER | OP_APPROVED_SWAP,
                allowedToken: address(usdc),
                allowedOutputToken: address(wphrs),
                allowedAdapter: address(demoSwap),
                allowedRecipient: MERCHANT,
                maxAssetSpend: maxTotal,
                maxSpendPerTx: maxPerTx,
                requestedGasBudget: 0.5 ether,
                requestedMaxGasPerTx: 300_000,
                requestedTxQuota: 10,
                validAfter: uint64(block.timestamp),
                validUntil: uint64(block.timestamp + 3600)
            });
    }

    function _authorizeGrant(
        LighthouseWallet targetWallet,
        GasKeyCreateParams memory params
    ) internal returns (bytes32 grantId) {
        uint256 opNonce = targetWallet.nonce();
        uint64 deadline = uint64(block.timestamp + 300);
        bytes32 digest = targetWallet.getCreateGasKeyDigest(params, opNonce, deadline, RELAYER);
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            digest,
            RP_ID_HASH,
            ORIGIN
        );
        VmAddress.vm.prank(RELAYER);
        grantId = targetWallet.authorizeGasKey(params, opNonce, deadline, RELAYER, assertion);
    }

    function _updateGrant(
        LighthouseWallet targetWallet,
        GasKeyUpdateParams memory params
    ) internal {
        uint256 opNonce = targetWallet.nonce();
        uint64 deadline = uint64(block.timestamp + 300);
        bytes32 digest = targetWallet.getUpdateGasKeyDigest(params, opNonce, deadline, RELAYER);
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            digest,
            RP_ID_HASH,
            ORIGIN
        );
        VmAddress.vm.prank(RELAYER);
        targetWallet.updateGasKey(params, opNonce, deadline, RELAYER, assertion);
    }

    function _revokeGrant(
        LighthouseWallet targetWallet,
        bytes32 grantId,
        uint32 expectedAuthVersion
    ) internal {
        uint256 opNonce = targetWallet.nonce();
        uint64 deadline = uint64(block.timestamp + 300);
        bytes32 digest = targetWallet.getRevokeGasKeyDigest(
            grantId,
            expectedAuthVersion,
            opNonce,
            deadline,
            RELAYER
        );
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            digest,
            RP_ID_HASH,
            ORIGIN
        );
        VmAddress.vm.prank(RELAYER);
        targetWallet.revokeGasKey(grantId, expectedAuthVersion, opNonce, deadline, RELAYER, assertion);
    }

    function testPasskeyAuthorizeAgentAndIndependentSponsorConsent() public {
        GasKeyCreateParams memory params = _defaultCreateParams(AGENT_A, 500e6, 200e6);
        bytes32 grantId = _authorizeGrant(wallet, params);

        GasKeyGrant memory grant = registry.getGrant(grantId);
        require(grant.wallet == address(wallet), "wallet mismatch");
        require(grant.agent == AGENT_A, "agent mismatch");
        require(grant.sponsor == SPONSOR, "sponsor mismatch");
        require(grant.sponsorStatus == SponsorApprovalStatus.PENDING, "sponsor must start PENDING");
        require(!registry.isSponsorApproved(grantId), "must not be approved on owner grant alone");
        require(grant.approvedGasBudget == 0 && grant.approvedTxQuota == 0, "approved gas must be 0");
        require(registry.activeGrantId(address(wallet), AGENT_A) == grantId, "active grant mismatch");

        // Owner/wallet/agent cannot self-approve third-party sponsor funds
        VmAddress.vm.prank(address(wallet));
        VmAddress.vm.expectRevert(LighthouseGasKeyRegistry.UnauthorizedSponsor.selector);
        registry.approveSponsorship(grantId, 0.5 ether, 300_000, 10);

        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseGasKeyRegistry.UnauthorizedSponsor.selector);
        registry.approveSponsorship(grantId, 0.5 ether, 300_000, 10);

        // Sponsor cannot exceed owner's requested ceiling
        VmAddress.vm.prank(SPONSOR);
        VmAddress.vm.expectRevert(LighthouseGasKeyRegistry.ApprovedGasExceedsRequested.selector);
        registry.approveSponsorship(grantId, 1 ether, 300_000, 10);

        // Sponsor independently approves a bounded subset
        VmAddress.vm.prank(SPONSOR);
        registry.approveSponsorship(grantId, 0.25 ether, 250_000, 5);
        require(registry.isSponsorApproved(grantId), "sponsor must be approved");

        // Sponsor revokes without affecting wallet ownership
        VmAddress.vm.prank(SPONSOR);
        registry.revokeSponsorship(grantId);
        require(!registry.isSponsorApproved(grantId), "sponsor must be revoked");
    }

    function testAgentExecutesTransferAndSwapWithoutNewPasskey() public {
        bytes32 grantId = _authorizeGrant(wallet, _defaultCreateParams(AGENT_A, 500e6, 250e6));
        uint256 ownerNonceAfterCreate = wallet.nonce();

        // 1. Controlled ERC-20 transfer (without needing sponsor approval for local asset test)
        LighthouseWallet.AgentOperation memory transferOp = LighthouseWallet.AgentOperation({
            grantId: grantId,
            kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
            tokenIn: address(usdc),
            tokenOut: address(0),
            adapter: address(0),
            recipient: MERCHANT,
            amountIn: 150e6,
            minAmountOut: 0,
            deadline: uint64(block.timestamp + 120)
        });
        VmAddress.vm.prank(AGENT_A);
        wallet.executeWithGasKey(transferOp);

        require(usdc.balanceOf(MERCHANT) == 150e6, "merchant balance mismatch");
        require(wallet.nonce() == ownerNonceAfterCreate, "agent exec must not alter owner nonce");
        require(registry.remainingAssetAllowance(grantId) == 350e6, "remaining allowance mismatch");

        // 2. Controlled DemoSwap with wallet-only proceeds and cleared allowance
        LighthouseWallet.AgentOperation memory swapOp = LighthouseWallet.AgentOperation({
            grantId: grantId,
            kind: LighthouseWallet.AgentActionKind.APPROVED_SWAP,
            tokenIn: address(usdc),
            tokenOut: address(wphrs),
            adapter: address(demoSwap),
            recipient: address(wallet),
            amountIn: 200e6,
            minAmountOut: 100e18,
            deadline: uint64(block.timestamp + 120)
        });
        VmAddress.vm.prank(AGENT_A);
        uint256 out = wallet.executeWithGasKey(swapOp);

        require(out == 100e18, "swap output mismatch");
        require(wphrs.balanceOf(address(wallet)) == 100e18, "wallet proceeds mismatch");
        require(usdc.allowance(address(wallet), address(demoSwap)) == 0, "residual allowance must be 0");
        require(registry.remainingAssetAllowance(grantId) == 150e6, "remaining allowance mismatch");
    }

    function testRejectsUnauthorizedCallerAndOverLimit() public {
        bytes32 grantId = _authorizeGrant(wallet, _defaultCreateParams(AGENT_A, 300e6, 200e6));

        LighthouseWallet.AgentOperation memory op = LighthouseWallet.AgentOperation({
            grantId: grantId,
            kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
            tokenIn: address(usdc),
            tokenOut: address(0),
            adapter: address(0),
            recipient: MERCHANT,
            amountIn: 150e6,
            minAmountOut: 0,
            deadline: uint64(block.timestamp + 120)
        });

        // Unauthorized Agent C and Relayer rejected
        VmAddress.vm.prank(AGENT_C);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidAgentCaller.selector);
        wallet.executeWithGasKey(op);

        VmAddress.vm.prank(RELAYER);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidAgentCaller.selector);
        wallet.executeWithGasKey(op);

        // Per-tx cap exceeded (201 > 200)
        op.amountIn = 201e6;
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidOperation.selector);
        wallet.executeWithGasKey(op);

        // First valid spend of 200e6 succeeds (remaining 100e6)
        op.amountIn = 200e6;
        VmAddress.vm.prank(AGENT_A);
        wallet.executeWithGasKey(op);

        // Second spend of 101e6 exceeds cumulative lifetime cap (200 + 101 > 300)
        op.amountIn = 101e6;
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseGasKeyRegistry.AssetLimitExceeded.selector);
        wallet.executeWithGasKey(op);

        // Exact remaining 100e6 succeeds
        op.amountIn = 100e6;
        VmAddress.vm.prank(AGENT_A);
        wallet.executeWithGasKey(op);
        require(registry.remainingAssetAllowance(grantId) == 0, "cap should be exhausted");
    }

    function testRejectsTokenRecipientAdapterAndSlippageSubstitutions() public {
        bytes32 grantId = _authorizeGrant(wallet, _defaultCreateParams(AGENT_A, 500e6, 200e6));

        // 1. Token substitution
        LighthouseWallet.AgentOperation memory op = LighthouseWallet.AgentOperation({
            grantId: grantId,
            kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
            tokenIn: address(rogueToken),
            tokenOut: address(0),
            adapter: address(0),
            recipient: MERCHANT,
            amountIn: 50e6,
            minAmountOut: 0,
            deadline: uint64(block.timestamp + 120)
        });
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidOperation.selector);
        wallet.executeWithGasKey(op);

        // 2. Recipient substitution on transfer
        op.tokenIn = address(usdc);
        op.recipient = AGENT_C;
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidOperation.selector);
        wallet.executeWithGasKey(op);

        // 3. Swap trying to send proceeds outside wallet
        LighthouseWallet.AgentOperation memory badSwap = LighthouseWallet.AgentOperation({
            grantId: grantId,
            kind: LighthouseWallet.AgentActionKind.APPROVED_SWAP,
            tokenIn: address(usdc),
            tokenOut: address(wphrs),
            adapter: address(demoSwap),
            recipient: AGENT_A,
            amountIn: 100e6,
            minAmountOut: 50e18,
            deadline: uint64(block.timestamp + 120)
        });
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidOperation.selector);
        wallet.executeWithGasKey(badSwap);

        // 4. Wrong adapter
        badSwap.recipient = address(wallet);
        badSwap.adapter = address(0xDEAD);
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidOperation.selector);
        wallet.executeWithGasKey(badSwap);

        // 5. Wrong output token
        badSwap.adapter = address(demoSwap);
        badSwap.tokenOut = address(rogueToken);
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidOperation.selector);
        wallet.executeWithGasKey(badSwap);

        // 6. Excessive minAmountOut reverts slippage
        badSwap.tokenOut = address(wphrs);
        badSwap.minAmountOut = 51e18; // rate gives 50e18
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert();
        wallet.executeWithGasKey(badSwap);
    }

    function testRejectsBeforeValidAfterAfterExpiryAndAfterRevocation() public {
        GasKeyCreateParams memory params = _defaultCreateParams(AGENT_A, 500e6, 200e6);
        params.validAfter = uint64(block.timestamp + 100);
        params.validUntil = uint64(block.timestamp + 200);
        bytes32 grantId = _authorizeGrant(wallet, params);

        LighthouseWallet.AgentOperation memory op = LighthouseWallet.AgentOperation({
            grantId: grantId,
            kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
            tokenIn: address(usdc),
            tokenOut: address(0),
            adapter: address(0),
            recipient: MERCHANT,
            amountIn: 50e6,
            minAmountOut: 0,
            deadline: uint64(block.timestamp + 500)
        });

        // Before validAfter
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseWallet.InactiveGasKey.selector);
        wallet.executeWithGasKey(op);

        // Inside window succeeds
        VmAddress.vm.warp(block.timestamp + 150);
        VmAddress.vm.prank(AGENT_A);
        wallet.executeWithGasKey(op);

        // Revocation via passkey blocks subsequent calls
        _revokeGrant(wallet, grantId, 1);
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseWallet.InactiveGasKey.selector);
        wallet.executeWithGasKey(op);

        // Expiry check on fresh grant
        GasKeyCreateParams memory p2 = _defaultCreateParams(AGENT_A, 200e6, 100e6);
        p2.validUntil = uint64(block.timestamp + 60);
        bytes32 grantId2 = _authorizeGrant(wallet, p2);
        op.grantId = grantId2;
        VmAddress.vm.warp(block.timestamp + 61);
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseWallet.InactiveGasKey.selector);
        wallet.executeWithGasKey(op);
    }

    function testUpdateVersionReplayAndNoLifetimeSpendReset() public {
        bytes32 grantId = _authorizeGrant(wallet, _defaultCreateParams(AGENT_A, 500e6, 250e6));
        VmAddress.vm.prank(SPONSOR);
        registry.approveSponsorship(grantId, 0.5 ether, 300_000, 10);

        // Spend 200e6
        VmAddress.vm.prank(AGENT_A);
        wallet.executeWithGasKey(
            LighthouseWallet.AgentOperation({
                grantId: grantId,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(usdc),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: 200e6,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 120)
            })
        );

        // Cannot lower maxAssetSpend below already spent 200e6
        GasKeyUpdateParams memory badUpdate = GasKeyUpdateParams({
            grantId: grantId,
            expectedAuthVersion: 1,
            allowedOpsMask: OP_ERC20_TRANSFER,
            allowedToken: address(usdc),
            allowedOutputToken: address(0),
            allowedAdapter: address(0),
            allowedRecipient: MERCHANT,
            maxAssetSpend: 150e6,
            maxSpendPerTx: 150e6,
            requestedGasBudget: 0.5 ether,
            requestedMaxGasPerTx: 300_000,
            requestedTxQuota: 10,
            validAfter: uint64(block.timestamp),
            validUntil: uint64(block.timestamp + 3600)
        });
        uint256 nonceBefore = wallet.nonce();
        uint64 dl = uint64(block.timestamp + 300);
        bytes32 badDigest = wallet.getUpdateGasKeyDigest(badUpdate, nonceBefore, dl, RELAYER);
        WebAuthnAssertion memory badAssert = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            badDigest,
            RP_ID_HASH,
            ORIGIN
        );
        VmAddress.vm.prank(RELAYER);
        VmAddress.vm.expectRevert(LighthouseGasKeyRegistry.AssetCapBelowSpent.selector);
        wallet.updateGasKey(badUpdate, nonceBefore, dl, RELAYER, badAssert);

        // Valid update changing requestedGasBudget resets sponsorStatus -> PENDING and bumps authVersion -> 2
        GasKeyUpdateParams memory goodUpdate = badUpdate;
        goodUpdate.maxAssetSpend = 600e6;
        goodUpdate.maxSpendPerTx = 250e6;
        goodUpdate.requestedGasBudget = 0.8 ether;
        _updateGrant(wallet, goodUpdate);

        GasKeyGrant memory updated = registry.getGrant(grantId);
        require(updated.authVersion == 2, "authVersion must be 2");
        require(updated.assetSpent == 200e6, "assetSpent must never reset");
        require(updated.sponsorStatus == SponsorApprovalStatus.PENDING, "gas change must reset sponsorStatus");

        // Stale expectedAuthVersion (1) fails
        goodUpdate.expectedAuthVersion = 1;
        uint256 n2 = wallet.nonce();
        bytes32 staleDigest = wallet.getUpdateGasKeyDigest(goodUpdate, n2, dl, RELAYER);
        WebAuthnAssertion memory staleAssert = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            staleDigest,
            RP_ID_HASH,
            ORIGIN
        );
        VmAddress.vm.prank(RELAYER);
        VmAddress.vm.expectRevert(LighthouseGasKeyRegistry.AuthVersionMismatch.selector);
        wallet.updateGasKey(goodUpdate, n2, dl, RELAYER, staleAssert);

        // Replay of authorization nonce fails
        uint256 opNonce = wallet.nonce();
        bytes32 revDigest = wallet.getRevokeGasKeyDigest(grantId, 2, opNonce, dl, RELAYER);
        WebAuthnAssertion memory revAssert = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            revDigest,
            RP_ID_HASH,
            ORIGIN
        );
        VmAddress.vm.prank(RELAYER);
        wallet.revokeGasKey(grantId, 2, opNonce, dl, RELAYER, revAssert);

        VmAddress.vm.prank(RELAYER);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidNonce.selector);
        wallet.revokeGasKey(grantId, 2, opNonce, dl, RELAYER, revAssert);
    }

    function testCrossWalletIsolationAndAccountAVsAccountB() public {
        // Account A and Account B independent grants on wallet 1
        bytes32 grantA = _authorizeGrant(wallet, _defaultCreateParams(AGENT_A, 200e6, 200e6));
        bytes32 grantB = _authorizeGrant(wallet, _defaultCreateParams(AGENT_B, 300e6, 300e6));

        // Exhaust Account A's 200e6 allocation
        VmAddress.vm.prank(AGENT_A);
        wallet.executeWithGasKey(
            LighthouseWallet.AgentOperation({
                grantId: grantA,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(usdc),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: 200e6,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 120)
            })
        );

        // Account A further spend fails
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseGasKeyRegistry.AssetLimitExceeded.selector);
        wallet.executeWithGasKey(
            LighthouseWallet.AgentOperation({
                grantId: grantA,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(usdc),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: 1e6,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 120)
            })
        );

        // Account B remains completely unaffected and executes 250e6
        VmAddress.vm.prank(AGENT_B);
        wallet.executeWithGasKey(
            LighthouseWallet.AgentOperation({
                grantId: grantB,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(usdc),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: 250e6,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 120)
            })
        );
        require(registry.remainingAssetAllowance(grantB) == 50e6, "Account B remaining mismatch");

        // Cross-wallet isolation: wallet2 cannot execute wallet1's grantB or mutate it in registry
        VmAddress.vm.prank(AGENT_B);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidAgentCaller.selector);
        wallet2.executeWithGasKey(
            LighthouseWallet.AgentOperation({
                grantId: grantB,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(usdc),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: 10e6,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 120)
            })
        );

        VmAddress.vm.prank(address(wallet2));
        VmAddress.vm.expectRevert(LighthouseGasKeyRegistry.UnauthorizedWallet.selector);
        registry.revokeGrant(grantB, 1);
    }

    function testPrivilegeEscalationMaliciousTokenAndReentrancy() public {
        bytes32 grantId = _authorizeGrant(wallet, _defaultCreateParams(AGENT_A, 500e6, 200e6));

        // 1. Agent cannot invoke passkey-only functions
        LighthouseWallet.OwnerOperation memory ownerOp = LighthouseWallet.OwnerOperation({
            kind: LighthouseWallet.OperationKind.NATIVE_TRANSFER,
            target: AGENT_A,
            recipient: address(0),
            value: 1 ether,
            data: "",
            nonce: wallet.nonce(),
            deadline: uint64(block.timestamp + 120),
            allowedRelayer: address(0)
        });
        WebAuthnAssertion memory fakeAssert = WebAuthnAssertion({
            authenticatorData: new bytes(37),
            clientDataJSON: "{}",
            r: bytes32(uint256(1)),
            s: bytes32(uint256(1))
        });
        VmAddress.vm.prank(AGENT_A);
        VmAddress.vm.expectRevert(LighthouseWallet.InvalidPasskeyAssertion.selector);
        wallet.executeWithPasskey(ownerOp, fakeAssert);

        // 2. Malicious over-draining token blocked by UnexpectedTokenOutflow
        MaliciousOverdrainingToken overToken = new MaliciousOverdrainingToken();
        overToken.mint(address(wallet), 1_000e6);
        GasKeyCreateParams memory overParams = _defaultCreateParams(AGENT_B, 500e6, 200e6);
        overParams.allowedToken = address(overToken);
        overParams.allowedOpsMask = OP_ERC20_TRANSFER;
        overParams.allowedOutputToken = address(0);
        overParams.allowedAdapter = address(0);
        bytes32 overGrant = _authorizeGrant(wallet, overParams);

        VmAddress.vm.prank(AGENT_B);
        VmAddress.vm.expectRevert(
            abi.encodeWithSelector(LighthouseWallet.UnexpectedTokenOutflow.selector, 200e6, 100e6)
        );
        wallet.executeWithGasKey(
            LighthouseWallet.AgentOperation({
                grantId: overGrant,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(overToken),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: 100e6,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 120)
            })
        );

        // 3. Reentrant token blocked by nonReentrant
        ReentrantToken reToken = new ReentrantToken();
        reToken.mint(address(wallet), 1_000e6);
        GasKeyCreateParams memory reParams = overParams;
        reParams.agent = AGENT_C;
        reParams.allowedToken = address(reToken);
        bytes32 reGrant = _authorizeGrant(wallet, reParams);

        LighthouseWallet.AgentOperation memory reOp = LighthouseWallet.AgentOperation({
            grantId: reGrant,
            kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
            tokenIn: address(reToken),
            tokenOut: address(0),
            adapter: address(0),
            recipient: MERCHANT,
            amountIn: 50e6,
            minAmountOut: 0,
            deadline: uint64(block.timestamp + 120)
        });
        reToken.armReentry(wallet, AGENT_C, reOp);

        VmAddress.vm.prank(AGENT_C);
        wallet.executeWithGasKey(reOp);
        require(reToken.attemptedReentry(), "reentry must be attempted");
        require(reToken.reentryReverted(), "reentrant executeWithGasKey must revert");
        require(registry.getGrant(reGrant).assetSpent == 50e6, "assetSpent must only count once");

        // 4. Lying swap adapter blocked by balance-delta InsufficientOutputAmount
        LyingSwapAdapter lying = new LyingSwapAdapter();
        GasKeyCreateParams memory lyingParams = _defaultCreateParams(
            address(0xD44444),
            500e6,
            200e6
        );
        lyingParams.allowedOpsMask = OP_APPROVED_SWAP;
        lyingParams.allowedRecipient = address(0);
        lyingParams.allowedAdapter = address(lying);
        bytes32 lyingGrant = _authorizeGrant(wallet, lyingParams);

        VmAddress.vm.prank(address(0xD44444));
        VmAddress.vm.expectRevert(
            abi.encodeWithSelector(LighthouseWallet.InsufficientOutputAmount.selector, 0, 50e18)
        );
        wallet.executeWithGasKey(
            LighthouseWallet.AgentOperation({
                grantId: lyingGrant,
                kind: LighthouseWallet.AgentActionKind.APPROVED_SWAP,
                tokenIn: address(usdc),
                tokenOut: address(wphrs),
                adapter: address(lying),
                recipient: address(wallet),
                amountIn: 100e6,
                minAmountOut: 50e18,
                deadline: uint64(block.timestamp + 120)
            })
        );
        // Keep grantId variable referenced cleanly
        require(grantId != bytes32(0), "grantId valid");
    }

    function testFuzzCumulativeAssetLimitEnforcement(uint64 firstSpend, uint64 secondSpend) public {
        uint256 cap = 500e6;
        VmAddress.vm.assume(firstSpend > 0 && firstSpend <= cap);
        VmAddress.vm.assume(secondSpend > 0 && secondSpend <= cap);

        bytes32 grantId = _authorizeGrant(wallet, _defaultCreateParams(AGENT_A, cap, cap));
        LighthouseWallet.AgentOperation memory op = LighthouseWallet.AgentOperation({
            grantId: grantId,
            kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
            tokenIn: address(usdc),
            tokenOut: address(0),
            adapter: address(0),
            recipient: MERCHANT,
            amountIn: firstSpend,
            minAmountOut: 0,
            deadline: uint64(block.timestamp + 120)
        });
        VmAddress.vm.prank(AGENT_A);
        wallet.executeWithGasKey(op);

        op.amountIn = secondSpend;
        if (uint256(firstSpend) + uint256(secondSpend) > cap) {
            VmAddress.vm.prank(AGENT_A);
            VmAddress.vm.expectRevert(LighthouseGasKeyRegistry.AssetLimitExceeded.selector);
            wallet.executeWithGasKey(op);
            require(registry.getGrant(grantId).assetSpent == firstSpend, "spent unchanged on revert");
        } else {
            VmAddress.vm.prank(AGENT_A);
            wallet.executeWithGasKey(op);
            require(
                registry.getGrant(grantId).assetSpent == uint256(firstSpend) + uint256(secondSpend),
                "cumulative spent mismatch"
            );
        }
    }

    function testFuzzAccountAAndBIndependentAllocations(uint64 spendA, uint64 spendB) public {
        uint256 cap = 400e6;
        VmAddress.vm.assume(spendA > 0 && spendA <= cap);
        VmAddress.vm.assume(spendB > 0 && spendB <= cap);

        bytes32 grantA = _authorizeGrant(wallet, _defaultCreateParams(AGENT_A, cap, cap));
        bytes32 grantB = _authorizeGrant(wallet, _defaultCreateParams(AGENT_B, cap, cap));

        VmAddress.vm.prank(AGENT_A);
        wallet.executeWithGasKey(
            LighthouseWallet.AgentOperation({
                grantId: grantA,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(usdc),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: spendA,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 120)
            })
        );

        VmAddress.vm.prank(AGENT_B);
        wallet.executeWithGasKey(
            LighthouseWallet.AgentOperation({
                grantId: grantB,
                kind: LighthouseWallet.AgentActionKind.ERC20_TRANSFER,
                tokenIn: address(usdc),
                tokenOut: address(0),
                adapter: address(0),
                recipient: MERCHANT,
                amountIn: spendB,
                minAmountOut: 0,
                deadline: uint64(block.timestamp + 120)
            })
        );

        require(registry.getGrant(grantA).assetSpent == spendA, "A spent mismatch");
        require(registry.getGrant(grantB).assetSpent == spendB, "B spent mismatch");
        require(registry.remainingAssetAllowance(grantA) == cap - spendA, "A remaining mismatch");
        require(registry.remainingAssetAllowance(grantB) == cap - spendB, "B remaining mismatch");
    }
}

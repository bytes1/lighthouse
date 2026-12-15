// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Call, IERC165, ISponsor, PaymentContext} from "../src/interfaces/ISponsor.sol";
import {ISponsorRegistry} from "../src/interfaces/ISponsorRegistry.sol";

contract PharosProtocolProbeTest {
    function testWillPaySelectorMatchesSpec() public pure {
        require(ISponsor.willPay.selector == bytes4(0x1e0cf379), "willPay selector mismatch");
        require(type(ISponsor).interfaceId == bytes4(0x1e0cf379), "ISponsor interfaceId mismatch");
        require(type(IERC165).interfaceId == bytes4(0x01ffc9a7), "IERC165 interfaceId mismatch");
    }

    function testSponsorRegistrySelectorsMatchAtlantic() public pure {
        require(ISponsorRegistry.cfg.selector == bytes4(0x0457dad2), "cfg selector mismatch");
        require(ISponsorRegistry.paused.selector == bytes4(0x5c975abb), "paused selector mismatch");
        require(ISponsorRegistry.lockedBalanceOf.selector == bytes4(0x59355736), "lockedBalanceOf selector mismatch");
        require(ISponsorRegistry.withdrawalOf.selector == bytes4(0x14bf9d2b), "withdrawalOf selector mismatch");
        require(ISponsorRegistry.lock.selector == bytes4(0xf83d08ba), "lock selector mismatch");
        require(ISponsorRegistry.lockFor.selector == bytes4(0xe6b512d4), "lockFor selector mismatch");
        require(ISponsorRegistry.withdraw.selector == bytes4(0x2e1a7d4d), "withdraw selector mismatch");
        require(ISponsorRegistry.claim.selector == bytes4(0x4e71d92d), "claim selector mismatch");
        require(ISponsorRegistry.setMaxGasPrice.selector == bytes4(0xd2fa635e), "setMaxGasPrice selector mismatch");
    }

    function testPaymentContextEncodingRoundTrip() public pure {
        Call[] memory calls = new Call[](1);
        calls[0] = Call({
            to: address(0x1111111111111111111111111111111111111111),
            value: 0,
            data: hex"a9059cbb"
        });

        PaymentContext memory ctx = PaymentContext({
            chainId: 688689,
            sender: address(0x2222222222222222222222222222222222222222),
            nonce: 7,
            gasLimit: 250000,
            maxFeePerGas: 1_000_000_000,
            maxPriorityFeePerGas: 0,
            calls: calls,
            payerData: hex"deadbeef"
        });

        bytes memory encoded = abi.encode(ctx);
        PaymentContext memory decoded = abi.decode(encoded, (PaymentContext));

        require(decoded.chainId == 688689, "chainId mismatch");
        require(decoded.sender == ctx.sender, "sender mismatch");
        require(decoded.nonce == 7, "nonce mismatch");
        require(decoded.gasLimit == 250000, "gasLimit mismatch");
        require(decoded.maxFeePerGas == 1_000_000_000, "maxFeePerGas mismatch");
        require(decoded.maxPriorityFeePerGas == 0, "maxPriorityFeePerGas mismatch");
        require(decoded.calls.length == 1, "calls length mismatch");
        require(decoded.calls[0].to == calls[0].to, "call.to mismatch");
        require(keccak256(decoded.calls[0].data) == keccak256(calls[0].data), "call.data mismatch");
        require(keccak256(decoded.payerData) == keccak256(ctx.payerData), "payerData mismatch");
    }

    function testP256PrecompileInputLayout() public pure {
        address p256Precompile = address(0x0000000000000000000000000000000000000100);
        require(p256Precompile == address(0x100), "precompile address mismatch");

        bytes32 hash = keccak256("Lighthouse P-256 vector");
        bytes32 r = bytes32(uint256(1));
        bytes32 s = bytes32(uint256(2));
        bytes32 qx = bytes32(uint256(3));
        bytes32 qy = bytes32(uint256(4));

        bytes memory input = abi.encodePacked(hash, r, s, qx, qy);
        require(input.length == 160, "EIP-7951 input must be 160 bytes");
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// @notice Official Pharos EIP-0x53 Call and 8-field PaymentContext interfaces.
/// @dev Pinned to PharosNetwork/pharos-proposal commit 64682a4369f17d061ebabb3bc8e3eddc4a39bb46.

struct Call {
    address to;
    uint256 value;
    bytes data;
}

struct PaymentContext {
    uint256 chainId;
    address sender;
    uint64 nonce;
    uint64 gasLimit;
    uint256 maxFeePerGas;
    uint256 maxPriorityFeePerGas;
    Call[] calls;
    bytes payerData;
}

interface IERC165 {
    /// @dev Expected interfaceId: 0x01ffc9a7
    function supportsInterface(bytes4 interfaceId) external view returns (bool);
}

interface ISponsor {
    /// @dev Expected selector / interfaceId: 0x1e0cf379
    function willPay(PaymentContext calldata ctx) external returns (bool willing);
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// @notice Verified subset of live Atlantic SponsorRegistry proxy (0x6971878d08a820dcd2ac83a879752788ade4f6c5).
/// @dev Every selector below was observed directly in the deployed implementation bytecode
///      (0x9a68e7edab08168e5f9cdd943d4290b1ad4af21a) and verified via read-only RPC probes.
interface ISponsorRegistry {
    /// @dev Selector: 0x0457dad2
    function cfg() external view returns (address);

    /// @dev Selector: 0x5c975abb
    function paused() external view returns (bool);

    /// @dev Selector: 0x59355736
    function lockedBalanceOf(address payer) external view returns (uint256);

    /// @dev Selector: 0x14bf9d2b. Returns two 32-byte words; exact unlock semantics
    ///      (timestamp vs block vs epoch) are pending official starter ABI confirmation.
    function withdrawalOf(address payer) external view returns (uint256 amount, uint256 unlockAt);

    /// @dev Selector: 0xf83d08ba
    function lock() external payable;

    /// @dev Selector: 0xe6b512d4
    function lockFor(address payer) external payable;

    /// @dev Selector: 0x2e1a7d4d
    function withdraw(uint256 amount) external;

    /// @dev Selector: 0x4e71d92d
    function claim() external;

    /// @dev Selector: 0xd2fa635e
    function setMaxGasPrice(uint256 maxGasPrice) external;
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IDemoSwap} from "../interfaces/IDemoSwap.sol";

/// @title DemoSwap
/// @notice Controlled fixed-rate testnet swap adapter for Lighthouse GasKey demonstrations.
contract DemoSwap is IDemoSwap, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 internal constant RATE_SCALE = 1e18;

    address public immutable owner;
    mapping(address => mapping(address => uint256)) public rateE18;

    error UnauthorizedOwner();
    error ZeroAddress();
    error InvalidAmount();
    error Expired();
    error PairNotConfigured();
    error SlippageExceeded(uint256 amountOut, uint256 minAmountOut);

    event RateUpdated(address indexed tokenIn, address indexed tokenOut, uint256 rateE18);
    event Swapped(
        address indexed caller,
        address indexed tokenIn,
        address indexed tokenOut,
        uint256 amountIn,
        uint256 amountOut,
        address recipient
    );

    constructor() {
        owner = msg.sender;
    }

    function setRate(address tokenIn, address tokenOut, uint256 newRateE18) external {
        if (msg.sender != owner) revert UnauthorizedOwner();
        if (tokenIn == address(0) || tokenOut == address(0) || tokenIn == tokenOut) {
            revert ZeroAddress();
        }
        rateE18[tokenIn][tokenOut] = newRateE18;
        emit RateUpdated(tokenIn, tokenOut, newRateE18);
    }

    /// @inheritdoc IDemoSwap
    function quoteExactIn(
        address tokenIn,
        address tokenOut,
        uint256 amountIn
    ) public view override returns (uint256 amountOut) {
        uint256 rate = rateE18[tokenIn][tokenOut];
        if (rate == 0) revert PairNotConfigured();
        amountOut = (amountIn * rate) / RATE_SCALE;
    }

    /// @inheritdoc IDemoSwap
    function swapExactTokensForTokens(
        address tokenIn,
        address tokenOut,
        uint256 amountIn,
        uint256 minAmountOut,
        address recipient,
        uint256 deadline
    ) external override nonReentrant returns (uint256 amountOut) {
        if (block.timestamp > deadline) revert Expired();
        if (amountIn == 0) revert InvalidAmount();
        if (recipient == address(0)) revert ZeroAddress();

        amountOut = quoteExactIn(tokenIn, tokenOut, amountIn);
        if (amountOut < minAmountOut) {
            revert SlippageExceeded(amountOut, minAmountOut);
        }

        IERC20(tokenIn).safeTransferFrom(msg.sender, address(this), amountIn);
        IERC20(tokenOut).safeTransfer(recipient, amountOut);

        emit Swapped(msg.sender, tokenIn, tokenOut, amountIn, amountOut, recipient);
    }
}

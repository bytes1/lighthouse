// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {DemoSwap} from "./DemoSwap.sol";
import {MockUSDC} from "./MockUSDC.sol";

/// @notice Single-use Atlantic fixture. No callable method can mint again or change the rate.
contract LighthouseDemoPair {
    MockUSDC public immutable input;
    MockUSDC public immutable output;
    DemoSwap public immutable adapter;

    constructor() {
        require(block.chainid == 688689, "Atlantic only");
        input = new MockUSDC("Lighthouse Test USD", "mUSDC", 6);
        output = new MockUSDC("Lighthouse Test Credit", "mLHT", 18);
        adapter = new DemoSwap();
        // 1,000,000 base units of input buy 2 * 10^18 output units.
        adapter.setRate(address(input), address(output), 2e30);
        input.mint(msg.sender, 100e6);
        output.mint(address(adapter), 200 ether);
    }
}

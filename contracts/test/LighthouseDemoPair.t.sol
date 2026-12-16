// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {LighthouseDemoPair} from "../src/demo/LighthouseDemoPair.sol";
import {DemoSwap} from "../src/demo/DemoSwap.sol";
import {MockUSDC} from "../src/demo/MockUSDC.sol";

interface PairTestVm {
    function chainId(uint256 id) external;
}

contract LighthouseDemoPairTest {
    PairTestVm constant vm = PairTestVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function testAtlanticFixtureAndSwap() public {
        vm.chainId(688689);
        LighthouseDemoPair pair = new LighthouseDemoPair();
        MockUSDC input = pair.input();
        MockUSDC output = pair.output();
        DemoSwap adapter = pair.adapter();
        require(input.decimals() == 6 && output.decimals() == 18);
        require(input.balanceOf(address(this)) == 100e6);
        require(output.balanceOf(address(adapter)) == 200 ether);
        require(input.minter() == address(pair) && output.minter() == address(pair));
        require(adapter.owner() == address(pair));
        require(adapter.quoteExactIn(address(input), address(output), 1e6) == 2 ether);
        input.approve(address(adapter), 1e6);
        adapter.swapExactTokensForTokens(address(input), address(output), 1e6, 1.99 ether, address(this), block.timestamp);
        require(output.balanceOf(address(this)) == 2 ether && input.balanceOf(address(this)) == 99e6);
    }

    function testRejectOtherChains() public {
        vm.chainId(1);
        try new LighthouseDemoPair() { revert("unexpected deployment"); } catch {}
    }
}

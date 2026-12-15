// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {WebAuthnVerifier} from "../src/WebAuthnVerifier.sol";
import {LighthouseGasKeyRegistry} from "../src/LighthouseGasKeyRegistry.sol";
import {LighthouseWalletFactory} from "../src/LighthouseWalletFactory.sol";
import {MockUSDC} from "../src/demo/MockUSDC.sol";
import {DemoSwap} from "../src/demo/DemoSwap.sol";

interface VmDeploy03 {
    function envUint(string calldata name) external view returns (uint256);
    function startBroadcast(uint256 privateKey) external;
    function stopBroadcast() external;
}

/// @notice Deployment script for Part 03 (Verifier + GasKeyRegistry + WalletFactory + Demo tokens/swap).
/// @dev Only execute with an independently funded, explicitly authorized non-assigned DEPLOYER_PRIVATE_KEY.
contract DeployPart03Script {
    VmDeploy03 internal constant vm = VmDeploy03(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    function run()
        external
        returns (
            WebAuthnVerifier verifier,
            LighthouseGasKeyRegistry registry,
            LighthouseWalletFactory factory,
            MockUSDC usdc,
            MockUSDC wphrsMock,
            DemoSwap demoSwap
        )
    {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        vm.startBroadcast(deployerKey);

        verifier = new WebAuthnVerifier();
        registry = new LighthouseGasKeyRegistry();
        factory = new LighthouseWalletFactory(address(verifier), address(registry));
        usdc = new MockUSDC("Mock USDC", "mUSDC", 6);
        wphrsMock = new MockUSDC("Mock Wrapped PHRS", "mWPHRS", 18);
        demoSwap = new DemoSwap();
        demoSwap.setRate(address(usdc), address(wphrsMock), 5e29); // 1 mUSDC (1e6) -> 0.5 mWPHRS (5e17)
        demoSwap.setRate(address(wphrsMock), address(usdc), 2e6); // 1 mWPHRS (1e18) -> 2 mUSDC (2e6)

        vm.stopBroadcast();
    }
}

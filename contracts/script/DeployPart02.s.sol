// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {WebAuthnVerifier} from "../src/WebAuthnVerifier.sol";
import {LighthouseGasKeyRegistry} from "../src/LighthouseGasKeyRegistry.sol";
import {LighthouseWalletFactory} from "../src/LighthouseWalletFactory.sol";

interface VmDeploy {
    function envUint(string calldata name) external view returns (uint256);
    function startBroadcast(uint256 privateKey) external;
    function stopBroadcast() external;
}

/// @notice Deployment script for Part 02 core contracts (with GasKeyRegistry dependency).
/// @dev Only execute with an independently funded, explicitly authorized non-assigned DEPLOYER_PRIVATE_KEY.
///      Never pass assigned challenge A/B/C keys here.
contract DeployPart02Script {
    VmDeploy internal constant vm = VmDeploy(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    function run()
        external
        returns (
            WebAuthnVerifier verifier,
            LighthouseGasKeyRegistry registry,
            LighthouseWalletFactory factory,
            address implementation
        )
    {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        vm.startBroadcast(deployerKey);

        verifier = new WebAuthnVerifier();
        registry = new LighthouseGasKeyRegistry();
        factory = new LighthouseWalletFactory(address(verifier), address(registry));
        implementation = factory.implementation();

        vm.stopBroadcast();
    }
}

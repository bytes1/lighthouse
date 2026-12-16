// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {WebAuthnVerifier} from "../src/WebAuthnVerifier.sol";
import {LighthouseGasKeyRegistry} from "../src/LighthouseGasKeyRegistry.sol";
import {LighthouseWalletFactory} from "../src/LighthouseWalletFactory.sol";
import {LighthouseSponsor} from "../src/LighthouseSponsor.sol";

interface VmDeploy04 {
    function envUint(string calldata name) external view returns (uint256);
    function startBroadcast(uint256 privateKey) external;
    function stopBroadcast() external;
}

/// @notice Deployment script for Part 04 including LighthouseSponsor against Atlantic SponsorRegistry.
/// @dev Only execute with an independently funded, explicitly authorized non-assigned DEPLOYER_PRIVATE_KEY.
///      Custom sponsor live activation on Atlantic additionally requires independent PHRS funding
///      meeting SponsorRegistry water level W.
contract DeployPart04Script {
    VmDeploy04 internal constant vm = VmDeploy04(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    address internal constant ATLANTIC_SPONSOR_REGISTRY =
        0x6971878D08a820dCd2ac83a879752788aDE4F6C5;

    function run()
        external
        returns (
            WebAuthnVerifier verifier,
            LighthouseGasKeyRegistry gasKeyRegistry,
            LighthouseWalletFactory factory,
            LighthouseSponsor sponsor
        )
    {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        vm.startBroadcast(deployerKey);

        verifier = new WebAuthnVerifier();
        gasKeyRegistry = new LighthouseGasKeyRegistry();
        factory = new LighthouseWalletFactory(address(verifier), address(gasKeyRegistry));
        sponsor = new LighthouseSponsor(
            ATLANTIC_SPONSOR_REGISTRY,
            address(gasKeyRegistry),
            address(factory),
            50 gwei
        );

        vm.stopBroadcast();
    }
}

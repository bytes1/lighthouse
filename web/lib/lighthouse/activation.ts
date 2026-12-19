import { encodeAbiParameters, keccak256, parseAbiParameters, type Address } from "viem";
import { encodeCreateWalletCalldata, type WalletIdentityConfig } from "@lighthouse/sdk";

export function activationChallenge(chainId: number, factory: Address, relayer: Address,
  identity: WalletIdentityConfig, deadline: number) {
  return keccak256(encodeAbiParameters(
    parseAbiParameters("string,uint256,address,address,bytes32,uint64"),
    ["Lighthouse wallet activation v1", BigInt(chainId), factory, relayer,
      keccak256(encodeCreateWalletCalldata(identity)), BigInt(deadline)]
  ));
}

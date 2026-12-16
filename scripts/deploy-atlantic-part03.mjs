import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const requireFromSdk = createRequire(path.join(ROOT_DIR, "packages", "sdk", "package.json"));

const { createPublicClient, createWalletClient, defineChain, encodeDeployData, getAddress, http } =
  requireFromSdk("viem");
const { privateKeyToAccount } = requireFromSdk("viem/accounts");

const RPC_URL = process.env.PHAROS_RPC_URL?.trim() || "https://atlantic.dplabs-internal.com";
const RAW_KEY = process.env.DEPLOYER_PRIVATE_KEY?.trim();

if (!RAW_KEY) {
  console.error("ERROR: DEPLOYER_PRIVATE_KEY environment variable is required.");
  process.exit(1);
}

const PRIVATE_KEY = RAW_KEY.startsWith("0x") ? RAW_KEY : `0x${RAW_KEY}`;

const pharosAtlantic = defineChain({
  id: 688689,
  name: "Pharos Atlantic Testnet",
  nativeCurrency: { name: "PHRS", symbol: "PHRS", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } }
});

function loadArtifact(solFile, contractName) {
  const fullPath = path.join(ROOT_DIR, "contracts", "out", solFile, `${contractName}.json`);
  const parsed = JSON.parse(readFileSync(fullPath, "utf8"));
  return {
    abi: parsed.abi,
    bytecode: parsed.bytecode.object
  };
}

async function deployOne(publicClient, walletClient, account, gasPrice, label, artifact, args = []) {
  const nonce = await publicClient.getTransactionCount({
    address: account.address,
    blockTag: "latest"
  });
  const data = encodeDeployData({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args
  });
  const estimatedGas = await publicClient.estimateGas({
    account: account.address,
    data,
    blockTag: "latest"
  });
  const gasLimit = (estimatedGas * 125n) / 100n;

  const hash = await walletClient.sendTransaction({
    account,
    data,
    nonce,
    gas: gasLimit,
    maxFeePerGas: gasPrice,
    maxPriorityFeePerGas: gasPrice > 1_000_000_000n ? 1_000_000_000n : gasPrice
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
  if (receipt.status !== "success" || !receipt.contractAddress) {
    throw new Error(`Deployment failed for ${label}: tx ${hash}, status ${receipt.status}`);
  }
  const address = getAddress(receipt.contractAddress);
  const code = await publicClient.getCode({ address });
  if (!code || code === "0x") {
    throw new Error(`No bytecode found at deployed ${label} (${address})`);
  }
  console.error(`[DEPLOYED] ${label}: ${address} (tx=${hash}, gasUsed=${receipt.gasUsed})`);
  return { address, txHash: hash, gasUsed: receipt.gasUsed.toString() };
}

async function main() {
  const account = privateKeyToAccount(PRIVATE_KEY);
  const transport = http(RPC_URL, { timeout: 30_000 });
  const publicClient = createPublicClient({ chain: pharosAtlantic, transport });
  const walletClient = createWalletClient({ account, chain: pharosAtlantic, transport });

  const chainId = await publicClient.getChainId();
  if (chainId !== 688689) {
    throw new Error(`Expected Atlantic chainId 688689, got ${chainId}`);
  }

  const startBalance = await publicClient.getBalance({
    address: account.address,
    blockTag: "latest"
  });
  const rawGasPrice = await publicClient.getGasPrice();
  const gasPrice = rawGasPrice > 1_000_000_000n ? rawGasPrice : 1_000_000_000n;

  console.error(`Deployer: ${account.address}`);
  console.error(`Starting Balance: ${startBalance.toString()} wei`);
  console.error(`Using gasPrice: ${gasPrice.toString()} wei`);

  const verifierArt = loadArtifact("WebAuthnVerifier.sol", "WebAuthnVerifier");
  const registryArt = loadArtifact("LighthouseGasKeyRegistry.sol", "LighthouseGasKeyRegistry");
  const factoryArt = loadArtifact("LighthouseWalletFactory.sol", "LighthouseWalletFactory");
  const mockUsdcArt = loadArtifact("MockUSDC.sol", "MockUSDC");
  const demoSwapArt = loadArtifact("DemoSwap.sol", "DemoSwap");

  const verifier = await deployOne(
    publicClient,
    walletClient,
    account,
    gasPrice,
    "WebAuthnVerifier",
    verifierArt
  );
  const gasKeyRegistry = await deployOne(
    publicClient,
    walletClient,
    account,
    gasPrice,
    "LighthouseGasKeyRegistry",
    registryArt
  );
  const walletFactory = await deployOne(
    publicClient,
    walletClient,
    account,
    gasPrice,
    "LighthouseWalletFactory",
    factoryArt,
    [verifier.address, gasKeyRegistry.address]
  );

  const [factoryVerifier, factoryRegistry, implementation] = await Promise.all([
    publicClient.readContract({
      address: walletFactory.address,
      abi: factoryArt.abi,
      functionName: "verifier"
    }),
    publicClient.readContract({
      address: walletFactory.address,
      abi: factoryArt.abi,
      functionName: "gasKeyRegistry"
    }),
    publicClient.readContract({
      address: walletFactory.address,
      abi: factoryArt.abi,
      functionName: "implementation"
    })
  ]);

  if (
    getAddress(factoryVerifier) !== verifier.address ||
    getAddress(factoryRegistry) !== gasKeyRegistry.address
  ) {
    throw new Error("Factory immutable links verification failed!");
  }

  const implCode = await publicClient.getCode({ address: getAddress(implementation) });
  if (!implCode || implCode === "0x") {
    throw new Error("Factory implementation bytecode missing!");
  }

  const mockUsdc = await deployOne(
    publicClient,
    walletClient,
    account,
    gasPrice,
    "MockUSDC (mUSDC)",
    mockUsdcArt,
    ["Mock USDC", "mUSDC", 6]
  );
  const mockWphrs = await deployOne(
    publicClient,
    walletClient,
    account,
    gasPrice,
    "MockUSDC (mWPHRS)",
    mockUsdcArt,
    ["Mock Wrapped PHRS", "mWPHRS", 18]
  );
  const demoSwap = await deployOne(
    publicClient,
    walletClient,
    account,
    gasPrice,
    "DemoSwap",
    demoSwapArt
  );

  // Configure DemoSwap rates: 1 mUSDC -> 0.5 mWPHRS (5e29) and 1 mWPHRS -> 2 mUSDC (2e6)
  for (const [label, args] of [
    ["DemoSwap.setRate(mUSDC->mWPHRS)", [mockUsdc.address, mockWphrs.address, 500000000000000000000000000000n]],
    ["DemoSwap.setRate(mWPHRS->mUSDC)", [mockWphrs.address, mockUsdc.address, 2000000n]]
  ]) {
    const nonce = await publicClient.getTransactionCount({
      address: account.address,
      blockTag: "latest"
    });
    const hash = await walletClient.writeContract({
      account,
      address: demoSwap.address,
      abi: demoSwapArt.abi,
      functionName: "setRate",
      args,
      nonce,
      gas: 120_000n,
      maxFeePerGas: gasPrice,
      maxPriorityFeePerGas: gasPrice > 1_000_000_000n ? 1_000_000_000n : gasPrice
    });
    const r = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
    if (r.status !== "success") {
      throw new Error(`${label} failed (${hash})`);
    }
    console.error(`[CONFIGURED] ${label} tx=${hash}`);
  }

  const endBalance = await publicClient.getBalance({
    address: account.address,
    blockTag: "latest"
  });

  console.log(
    JSON.stringify(
      {
        network: "Pharos Atlantic Testnet",
        chainId,
        deployer: account.address,
        startBalanceWei: startBalance.toString(),
        endBalanceWei: endBalance.toString(),
        totalSpentWei: (startBalance - endBalance).toString(),
        contracts: {
          webAuthnVerifier: verifier,
          gasKeyRegistry: gasKeyRegistry,
          walletFactory: {
            ...walletFactory,
            implementation: getAddress(implementation)
          },
          mockUsdc,
          mockWphrs,
          demoSwap
        }
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

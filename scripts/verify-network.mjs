import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const RPC_URL = process.env.PHAROS_RPC_URL || "https://atlantic.dplabs-internal.com";
const EXPECTED_CHAIN_ID = 688689;
const EXPECTED_CHAIN_ID_HEX = "0xa8231";

const ADDRESSES = {
  p256Precompile: "0x0000000000000000000000000000000000000100",
  chainConfig: "0x3100000000000000000000000000000000000000",
  sponsorRegistry: "0x6971878d08a820dcd2ac83a879752788ade4f6c5",
  faucetSponsor: "0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356",
  targetedSponsor: "0x78e4F60a08118F57b63f063bAC296cC38a4adA66"
};

const ERC1967_IMPL_SLOT =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

const SELECTORS = {
  getConfig: "0xb44bd51d", // getConfig(string)
  paused: "0x5c975abb", // paused()
  cfg: "0x0457dad2", // cfg()
  lockedBalanceOf: "0x59355736", // lockedBalanceOf(address)
  withdrawalOf: "0x14bf9d2b", // withdrawalOf(address)
  lock: "0xf83d08ba", // lock()
  lockFor: "0xe6b512d4", // lockFor(address)
  registry: "0x7b103999", // registry()
  periodSeconds: "0xf4514fa3", // periodSeconds()
  supportsInterface: "0x01ffc9a7" // supportsInterface(bytes4)
};

let rpcId = 1;
async function rpc(method, params = []) {
  const response = await fetch(RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params })
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from RPC for ${method}`);
  }
  return response.json();
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function padAddress(addr) {
  return addr.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

function encodeStringCall(selector, str) {
  const utf8 = Buffer.from(str, "utf8");
  const offset = (32).toString(16).padStart(64, "0");
  const len = utf8.length.toString(16).padStart(64, "0");
  const paddedLen = Math.ceil(utf8.length / 32) * 32;
  const data = Buffer.alloc(paddedLen);
  utf8.copy(data);
  return `${selector}${offset}${len}${data.toString("hex")}`;
}

function decodeAbiString(hex) {
  const clean = (hex || "").replace(/^0x/, "");
  if (clean.length < 128) return "";
  const offset = Number.parseInt(clean.slice(0, 64), 16) * 2;
  const len = Number.parseInt(clean.slice(offset, offset + 64), 16);
  const strHex = clean.slice(offset + 64, offset + 64 + len * 2);
  return Buffer.from(strHex, "hex").toString("utf8");
}

function decodeAddressWord(hex) {
  const clean = (hex || "").replace(/^0x/, "");
  assert(clean.length === 64, `Expected 32-byte word, got ${clean.length / 2} bytes`);
  return `0x${clean.slice(24)}`;
}

function formatWeiToEth(weiBigInt) {
  const whole = weiBigInt / 10n ** 18n;
  const frac = (weiBigInt % 10n ** 18n).toString().padStart(18, "0").slice(0, 6);
  return `${whole}.${frac}`;
}

async function probeNetworkMeta() {
  const [chainIdRes, clientRes, blockNumRes, gasPriceRes, priorityRes, latestBlkRes] =
    await Promise.all([
      rpc("eth_chainId"),
      rpc("web3_clientVersion"),
      rpc("eth_blockNumber"),
      rpc("eth_gasPrice"),
      rpc("eth_maxPriorityFeePerGas"),
      rpc("eth_getBlockByNumber", ["latest", false])
    ]);

  assert(
    chainIdRes.result === EXPECTED_CHAIN_ID_HEX,
    `Expected chainId ${EXPECTED_CHAIN_ID_HEX}, got ${chainIdRes.result}`
  );
  const blockNum = Number.parseInt(blockNumRes.result, 16);
  assert(Number.isFinite(blockNum) && blockNum > 0, "Invalid eth_blockNumber");

  return {
    rpcUrl: RPC_URL,
    chainId: EXPECTED_CHAIN_ID,
    chainIdHex: chainIdRes.result,
    clientVersion: clientRes.result,
    blockNumber: blockNum,
    blockNumberHex: blockNumRes.result,
    gasPriceWei: BigInt(gasPriceRes.result).toString(),
    maxPriorityFeePerGasWei: BigInt(priorityRes.result).toString(),
    latestBlockBaseFeeWei: BigInt(latestBlkRes.result.baseFeePerGas).toString(),
    latestBlockGasLimit: BigInt(latestBlkRes.result.gasLimit).toString()
  };
}

async function probeChainConfig() {
  const keys = ["sponsor.enabled", "consensus.max_block_txs_size", "chain.gas_price"];
  const values = {};
  for (const key of keys) {
    const res = await rpc("eth_call", [
      { to: ADDRESSES.chainConfig, data: encodeStringCall(SELECTORS.getConfig, key) },
      "latest"
    ]);
    assert(!res.error && res.result, `ChainConfig.getConfig(${key}) failed: ${JSON.stringify(res)}`);
    values[key] = decodeAbiString(res.result);
  }
  assert(values["sponsor.enabled"] === "true", `Expected sponsor.enabled=true, got ${values["sponsor.enabled"]}`);
  return values;
}

async function probeP256Precompile() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: "prime256v1"
  });
  const jwk = publicKey.export({ format: "jwk" });
  const qx = Buffer.from(jwk.x, "base64url");
  const qy = Buffer.from(jwk.y, "base64url");
  assert(qx.length === 32 && qy.length === 32, "P-256 public coordinates must be 32 bytes each");

  const msg = Buffer.from("Lighthouse P-256 precompile probe on Pharos Atlantic", "utf8");
  const hash = crypto.createHash("sha256").update(msg).digest();
  const sig = crypto.sign("sha256", msg, { key: privateKey, dsaEncoding: "ieee-p1363" });
  const r = sig.subarray(0, 32);
  const s = sig.subarray(32, 64);

  const validInput = `0x${Buffer.concat([hash, r, s, qx, qy]).toString("hex")}`;

  const badHash = Buffer.from(hash);
  badHash[0] ^= 0x01;
  const invalidHashInput = `0x${Buffer.concat([badHash, r, s, qx, qy]).toString("hex")}`;

  const badSigR = Buffer.from(r);
  badSigR[0] ^= 0x01;
  const invalidSigInput = `0x${Buffer.concat([hash, badSigR, s, qx, qy]).toString("hex")}`;

  const shortInput = `0x${hash.toString("hex")}`;

  const [validRes, invalidHashRes, invalidSigRes, shortRes, gasEstRes] = await Promise.all([
    rpc("eth_call", [{ to: ADDRESSES.p256Precompile, data: validInput }, "latest"]),
    rpc("eth_call", [{ to: ADDRESSES.p256Precompile, data: invalidHashInput }, "latest"]),
    rpc("eth_call", [{ to: ADDRESSES.p256Precompile, data: invalidSigInput }, "latest"]),
    rpc("eth_call", [{ to: ADDRESSES.p256Precompile, data: shortInput }, "latest"]),
    rpc("eth_estimateGas", [{ to: ADDRESSES.p256Precompile, data: validInput }])
  ]);

  const expectedValid = `0x${"0".repeat(63)}1`;
  assert(
    validRes.result === expectedValid,
    `P-256 valid vector failed: ${JSON.stringify(validRes)}`
  );
  assert(
    invalidHashRes.result === "0x",
    `P-256 invalid-hash vector expected 0x, got ${JSON.stringify(invalidHashRes)}`
  );
  assert(
    invalidSigRes.result === "0x",
    `P-256 invalid-sig vector expected 0x, got ${JSON.stringify(invalidSigRes)}`
  );
  assert(
    shortRes.result === "0x",
    `P-256 short-input vector expected 0x, got ${JSON.stringify(shortRes)}`
  );

  return {
    precompileAddress: ADDRESSES.p256Precompile,
    validResult: validRes.result,
    invalidHashResult: invalidHashRes.result,
    invalidSignatureResult: invalidSigRes.result,
    shortInputResult: shortRes.result,
    estimatedGas: BigInt(gasEstRes.result).toString(),
    status: "ATLANTIC CONFIRMED"
  };
}

async function probeSponsors() {
  const [
    regCodeRes,
    regImplSlotRes,
    pausedRes,
    cfgRes,
    dryLockRes,
    dryLockForRes
  ] = await Promise.all([
    rpc("eth_getCode", [ADDRESSES.sponsorRegistry, "latest"]),
    rpc("eth_getStorageAt", [ADDRESSES.sponsorRegistry, ERC1967_IMPL_SLOT, "latest"]),
    rpc("eth_call", [{ to: ADDRESSES.sponsorRegistry, data: SELECTORS.paused }, "latest"]),
    rpc("eth_call", [{ to: ADDRESSES.sponsorRegistry, data: SELECTORS.cfg }, "latest"]),
    rpc("eth_call", [
      {
        from: "0x000000000000000000000000000000000000dEaD",
        to: ADDRESSES.sponsorRegistry,
        data: SELECTORS.lock,
        value: "0x0"
      },
      "latest"
    ]),
    rpc("eth_call", [
      {
        from: "0x000000000000000000000000000000000000dEaD",
        to: ADDRESSES.sponsorRegistry,
        data: `${SELECTORS.lockFor}${padAddress(ADDRESSES.faucetSponsor)}`,
        value: "0x0"
      },
      "latest"
    ])
  ]);

  const regImplAddr = decodeAddressWord(regImplSlotRes.result);
  const regImplCodeRes = await rpc("eth_getCode", [regImplAddr, "latest"]);

  const dryLockMsg = dryLockRes.error?.message || "";
  const dryLockForMsg = dryLockForRes.error?.message || "";
  assert(
    dryLockMsg.includes("Nothing to lock") && dryLockForMsg.includes("Nothing to lock"),
    `Unexpected dry-run lock revert: lock=${dryLockMsg}, lockFor=${dryLockForMsg}`
  );

  const sponsorContracts = {};
  for (const [label, addr] of [
    ["faucetSponsor", ADDRESSES.faucetSponsor],
    ["targetedSponsor", ADDRESSES.targetedSponsor]
  ]) {
    const [codeRes, implSlotRes, lockedRes, withdrawalRes, spRegRes, erc165Res, isSponsorRes] =
      await Promise.all([
        rpc("eth_getCode", [addr, "latest"]),
        rpc("eth_getStorageAt", [addr, ERC1967_IMPL_SLOT, "latest"]),
        rpc("eth_call", [
          {
            to: ADDRESSES.sponsorRegistry,
            data: `${SELECTORS.lockedBalanceOf}${padAddress(addr)}`
          },
          "latest"
        ]),
        rpc("eth_call", [
          {
            to: ADDRESSES.sponsorRegistry,
            data: `${SELECTORS.withdrawalOf}${padAddress(addr)}`
          },
          "latest"
        ]),
        rpc("eth_call", [{ to: addr, data: SELECTORS.registry }, "latest"]),
        rpc("eth_call", [
          {
            to: addr,
            data: `${SELECTORS.supportsInterface}01ffc9a7${"0".repeat(56)}`
          },
          "latest"
        ]),
        rpc("eth_call", [
          {
            to: addr,
            data: `${SELECTORS.supportsInterface}1e0cf379${"0".repeat(56)}`
          },
          "latest"
        ])
      ]);

    const implAddr = decodeAddressWord(implSlotRes.result);
    const implCodeRes = await rpc("eth_getCode", [implAddr, "latest"]);
    const implCode = (implCodeRes.result || "").toLowerCase();
    assert(implCode.includes("1e0cf379"), `${label} impl missing willPay selector 0x1e0cf379`);

    let periodSeconds = null;
    if (label === "faucetSponsor") {
      const pRes = await rpc("eth_call", [{ to: addr, data: SELECTORS.periodSeconds }, "latest"]);
      periodSeconds = BigInt(pRes.result).toString();
    }

    const lockedWei = BigInt(lockedRes.result);
    const wRaw = (withdrawalRes.result || "").replace(/^0x/, "");
    const pendingAmountWei = wRaw.length >= 64 ? BigInt(`0x${wRaw.slice(0, 64)}`).toString() : "0";
    const pendingUnlockAt = wRaw.length >= 128 ? BigInt(`0x${wRaw.slice(64, 128)}`).toString() : "0";

    sponsorContracts[label] = {
      address: addr,
      proxyCodeBytes: (codeRes.result.length - 2) / 2,
      implementationAddress: implAddr,
      implementationCodeBytes: (implCodeRes.result.length - 2) / 2,
      hasWillPaySelectorInBytecode: implCode.includes("1e0cf379"),
      registryConfigured: decodeAddressWord(spRegRes.result),
      lockedBalanceWei: lockedWei.toString(),
      lockedBalancePhrsApprox: formatWeiToEth(lockedWei),
      pendingWithdrawalAmountWei: pendingAmountWei,
      pendingWithdrawalUnlockAt: pendingUnlockAt,
      periodSeconds,
      supportsInterface01ffc9a7: erc165Res.error ? `reverted (${erc165Res.error.message})` : erc165Res.result,
      supportsInterface1e0cf379: isSponsorRes.error ? `reverted (${isSponsorRes.error.message})` : isSponsorRes.result
    };
  }

  return {
    sponsorRegistry: {
      address: ADDRESSES.sponsorRegistry,
      proxyCodeBytes: (regCodeRes.result.length - 2) / 2,
      implementationAddress: regImplAddr,
      implementationCodeBytes: (regImplCodeRes.result.length - 2) / 2,
      paused: BigInt(pausedRes.result) !== 0n,
      cfg: decodeAddressWord(cfgRes.result),
      containsWillPaySelectorInBytecode: (regImplCodeRes.result || "").toLowerCase().includes("1e0cf379"),
      dryRunLockZeroValue: dryLockMsg,
      dryRunLockForZeroValue: dryLockForMsg
    },
    sponsors: sponsorContracts
  };
}

async function main() {
  const network = await probeNetworkMeta();
  const chainConfig = await probeChainConfig();
  const p256Precompile = await probeP256Precompile();
  const sponsorship = await probeSponsors();

  const hasIndependentDevKey = Boolean(process.env.DEV_SENDER_PRIVATE_KEY);

  const report = {
    part: "01",
    timestampUtc: new Date().toISOString(),
    status: "READ_ONLY_ATLANTIC_CONFIRMED_LIVE_TX_BLOCKED",
    network,
    chainConfig,
    p256Precompile,
    sponsorship,
    liveSponsoredTxProbe: {
      status: "BLOCKED",
      independentDevKeyConfigured: hasIndependentDevKey,
      assignedAccountsUsed: false,
      reason: hasIndependentDevKey
        ? "Read-only probe mode only; explicit developer authorization and independently funded non-assigned account confirmation required before broadcasting."
        : "No independently funded, explicitly authorized non-assigned DEV_SENDER_PRIVATE_KEY configured. Assigned A/B/C accounts must NOT be used before Part 06."
    }
  };

  const outPath = path.join(ROOT_DIR, "evidence", "part01-network-probe.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log("Atlantic chainId:", network.chainId, `(${network.chainIdHex})`);
  console.log("Client version:", network.clientVersion, "| Latest block:", network.blockNumber);
  console.log("ChainConfig sponsor.enabled:", chainConfig["sponsor.enabled"]);
  console.log("P-256 0x100:", p256Precompile.status, "| valid estGas:", p256Precompile.estimatedGas);
  console.log("SponsorRegistry:", sponsorship.sponsorRegistry.address, "| paused:", sponsorship.sponsorRegistry.paused);
  console.log("FaucetSponsor locked:", sponsorship.sponsors.faucetSponsor.lockedBalancePhrsApprox, "PHRS");
  console.log("TargetedSponsor locked:", sponsorship.sponsors.targetedSponsor.lockedBalancePhrsApprox, "PHRS");
  console.log("Live 0x53 broadcast:", report.liveSponsoredTxProbe.status);
  console.log("Wrote evidence report:", outPath);
}

main().catch((err) => {
  console.error("verify-network failed:", err);
  process.exit(1);
});

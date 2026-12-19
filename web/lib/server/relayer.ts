import {
  type Address,
  type Hex,
  decodeFunctionData,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  isAddress,
  isHex,
  keccak256,
  parseAbi,
  serializeTransaction,
  size
} from "viem";
import {
  buildEip1167InitCode,
  buildSponsoredTransactionRequest,
  callReadOnly,
  computeOwnerOperationDigest,
  computeRpIdHash,
  WEBAUTHN_VERIFIER_ABI,
  createLocalSecp256k1Signer,
  encodeCreateWalletCalldata,
  encodeExecuteWithPasskeyCalldata,
  getBalance,
  getCode,
  getRpcChainId,
  getTransactionCount,
  isValidP256PublicKey,
  type JsonRpcTransport,
  LIGHTHOUSE_WALLET_ABI,
  LIGHTHOUSE_WALLET_FACTORY_ABI,
  type LocalSecp256k1Signer,
  OperationKind,
  type OwnerOperation,
  predictLighthouseWalletAddress,
  readSponsorRegistryAccount,
  signSponsoredTransaction,
  submitRawSponsoredTransaction,
  type WalletIdentityConfig,
  type WebAuthnAssertion,
  ZERO_ADDRESS
} from "@lighthouse/sdk";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import { calldataFor, digestFor, type Approval } from "@/lib/lighthouse/gasKeys";
import { activationChallenge } from "@/lib/lighthouse/activation";
import { reserveHostedFee } from "./hostedBudget";
import { reserveRelayFee } from "./relayBudget";
import { faucet, faucetAllowance, previewFaucet, SponsorshipDenied } from "./faucet";
import type { FeePayerStatus } from "@/lib/lighthouse/activityStore";

if (typeof window !== "undefined") {
  throw new Error("web/lib/server/relayer.ts is server-only and must never run in the browser.");
}

const MAX_RELAY_BODY_BYTES = 16_384;
const ERC20_VIEW_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)"
]);

export interface RelayerEnvSettings {
  sharedLocal?: boolean;
  hostedOrigin?: string;
  localWallet?: Address;
  enabled: boolean;
  signer: LocalSecp256k1Signer | null;
  authToken: string | null;
  sponsorAddress: Address | null;
  maxGasLimit: bigint;
  maxRequestsPerMinute: number;
}

export interface RelayerPublicStatus {
  localWallet?: Address;
  enabled: boolean;
  configured: boolean;
  relayerAddress: Address | null;
  relayerBalanceWei: string | null;
  sponsorshipEligible: boolean;
  faucetEnabled: boolean;
  faucetAllowanceWei: string | null;
  feePayerMode:
    | "SPONSORSHIP_AVAILABLE"
    | "RELAYER_FUNDED"
    | "SPONSORSHIP_UNAVAILABLE";
  disclaimer: string;
}

export interface RelayerGateResult {
  ok: boolean;
  status?: number;
  code?: string;
  error?: string;
}

export interface RateLimitWindow {
  hits: Map<string, number[]>;
}

const defaultRateWindow: RateLimitWindow = { hits: new Map() };

function productionOrigin(env: Record<string, string | undefined>) {
  if (env.VERCEL_ENV !== "production" || !env.BLOB_READ_WRITE_TOKEN?.trim()) return;
  const origin = env.RELAYER_ORIGIN?.trim() || (env.VERCEL_PROJECT_PRODUCTION_URL
    ? "https://" + env.VERCEL_PROJECT_PRODUCTION_URL : "");
  try {
    const url = new URL(origin);
    if (url.protocol === "https:" && url.origin === origin && !url.port) return origin;
  } catch { /* Missing or malformed configuration keeps signing disabled. */ }
}

function sharedOrigin(settings: RelayerEnvSettings) {
  return settings.hostedOrigin ?? (settings.sharedLocal ? "http://localhost:3000" : undefined);
}

export function readRelayerEnvSettings(
  env: Record<string, string | undefined> = process.env
): RelayerEnvSettings {
  const sharedLocal = env.RELAYER_SHARED_LOCAL === "true";
  const scoped = env.RELAYER_LOCAL_WALLET !== undefined;
  const wallet = env.RELAYER_LOCAL_WALLET?.trim();
  const localWallet = wallet && isAddress(wallet) && getAddress(wallet) !== ZERO_ADDRESS
    ? getAddress(wallet) : undefined;
  const hosted = env.VERCEL === "1" || !!env.VERCEL_ENV || !!env.RELAYER_ORIGIN || !!env.BLOB_READ_WRITE_TOKEN;
  const hostedOrigin = hosted ? productionOrigin(env) : undefined;
  const enabled = env.RELAYER_ENABLED?.trim().toLowerCase() === "true" &&
    (hosted ? !!hostedOrigin && !scoped && !sharedLocal : !scoped || !!localWallet);
  const rawPk = hosted && !enabled ? undefined : env.RELAYER_PRIVATE_KEY?.trim();
  let signer: LocalSecp256k1Signer | null = null;
  if (rawPk) {
    try {
      const hexPk = (rawPk.startsWith("0x") ? rawPk : `0x${rawPk}`) as Hex;
      signer = createLocalSecp256k1Signer(hexPk);
    } catch {
      signer = null;
    }
  }

  const sponsorRaw = env.RELAYER_SPONSOR_ADDRESS?.trim() || (hosted ? faucet : undefined);
  const sponsorAddress =
    sponsorRaw && isAddress(sponsorRaw, { strict: false }) ? getAddress(sponsorRaw) : null;

  const gasRaw = env.RELAYER_MAX_GAS_LIMIT?.trim();
  const maxGasLimit = gasRaw && /^\d+$/.test(gasRaw) ? BigInt(gasRaw) : 1_200_000n;

  const rpmRaw = env.RELAYER_MAX_REQUESTS_PER_MIN?.trim();
  const maxRequestsPerMinute =
    rpmRaw && /^\d+$/.test(rpmRaw) ? Math.max(1, Number(rpmRaw)) : 10;

  return {
    sharedLocal,
    hostedOrigin,
    enabled: enabled && (!(sharedLocal || hosted) || (!scoped && sponsorAddress === faucet)) && (!sponsorRaw || (!!sponsorAddress && (!scoped || sponsorAddress === faucet))),
    signer,
    authToken: env.RELAYER_AUTH_TOKEN?.trim() || null,
    localWallet,
    sponsorAddress: scoped && sponsorAddress !== faucet ? null : sponsorAddress,
    maxGasLimit: hosted ? 950_000n : maxGasLimit,
    maxRequestsPerMinute: hosted ? 6 : maxRequestsPerMinute
  };
}

/**
 * Enforces disabled-by-default relaying, bounded request size, same-origin CSRF checks,
 * optional bearer token auth, and per-instance sliding-window rate limits.
 * NOTE: In-memory rate limiting is advisory per runtime instance and NOT a durable
 * cross-instance spending guard on serverless platforms like Vercel.
 */
export function checkRelayerSecurityGates(params: {
  settings: RelayerEnvSettings;
  originHeader: string | null;
  hostHeader: string | null;
  authTokenHeader: string | null;
  bodyBytes: number;
  clientKey: string;
  rateWindow?: RateLimitWindow;
  nowMs?: number;
}): RelayerGateResult {
  if (!params.settings.enabled) {
    return {
      ok: false,
      status: 403,
      code: "RELAYER_DISABLED",
      error: "Public relayer is disabled by default (set RELAYER_ENABLED=true only for explicitly authorized runs)."
    };
  }
  if (!params.settings.signer) {
    return {
      ok: false,
      status: 503,
      code: "RELAYER_UNCONFIGURED",
      error: "Server relayer key is not configured."
    };
  }
  if (params.bodyBytes > MAX_RELAY_BODY_BYTES) {
    return {
      ok: false,
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
      error: `Relay request exceeds ${MAX_RELAY_BODY_BYTES} byte limit.`
    };
  }
  const site = params.settings.hostedOrigin;
  if (site && (params.originHeader !== site || params.hostHeader !== new URL(site).host)) {
    return { ok: false, status: 403, code: "WRONG_SITE", error: "Use the production wallet site." };
  }
  if ((params.settings.sharedLocal || params.settings.localWallet) &&
      (params.originHeader !== "http://localhost:3000" || params.hostHeader !== "localhost:3000")) {
    return { ok: false, status: 403, code: "LOCAL_ORIGIN_REQUIRED", error: "Use http://localhost:3000." };
  }
  if (params.settings.sponsorAddress === faucet && (!params.originHeader || !params.hostHeader)) {
    return { ok: false, status: 403, code: "ORIGIN_REQUIRED", error: "Origin required." };
  }
  if (params.originHeader && params.hostHeader) {
    try {
      const originHost = new URL(params.originHeader).host.toLowerCase();
      if (originHost !== params.hostHeader.toLowerCase()) {
        return {
          ok: false,
          status: 403,
          code: "CSRF_ORIGIN_MISMATCH",
          error: `Cross-origin relay request rejected (${originHost} != ${params.hostHeader}).`
        };
      }
    } catch {
      return {
        ok: false,
        status: 403,
        code: "CSRF_ORIGIN_INVALID",
        error: "Invalid Origin header."
      };
    }
  }
  if (params.settings.authToken && params.authTokenHeader !== params.settings.authToken) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED_RELAY_REQUEST",
      error: "Missing or invalid relayer authorization token."
    };
  }

  const windowStore = params.rateWindow ?? defaultRateWindow;
  const now = params.nowMs ?? Date.now();
  const cutoff = now - 60_000;
  const clientKey = site ?? (params.settings.sharedLocal ? "localhost" : params.settings.localWallet ?? params.clientKey);
  const recent = (windowStore.hits.get(clientKey) ?? []).filter((t) => t > cutoff);
  if (recent.length >= params.settings.maxRequestsPerMinute) {
    return {
      ok: false,
      status: 429,
      code: "RATE_LIMIT_EXCEEDED",
      error: `Per-instance rate limit exceeded (${params.settings.maxRequestsPerMinute}/min). Note: not a durable multi-instance spending guard.`
    };
  }
  recent.push(now);
  windowStore.hits.set(clientKey, recent);

  return { ok: true };
}

export async function getRelayerPublicStatus(
  transport: JsonRpcTransport | null,
  settings: RelayerEnvSettings = readRelayerEnvSettings()
): Promise<RelayerPublicStatus> {
  const relayerAddress = settings.signer?.address ?? null;
  let relayerBalanceWei: string | null = null;
  let sponsorshipEligible = false;
  const faucetEnabled = settings.sponsorAddress === faucet;
  let remaining: bigint | null = null;

  if (transport && relayerAddress) {
    const bal = await getBalance(transport, relayerAddress, "latest").catch(() => null);
    relayerBalanceWei = bal !== null ? bal.toString() : null;

    if (faucetEnabled) remaining = await faucetAllowance(transport, relayerAddress).catch(() => null);
    if (settings.sponsorAddress) {
      const reg = await readSponsorRegistryAccount(
        transport,
        LIGHTHOUSE_WEB_CONFIG.protocol.sponsorRegistry,
        settings.sponsorAddress
      ).catch(() => null);
      sponsorshipEligible = Boolean(
        (!faucetEnabled || (remaining ?? 0n) > 0n) && reg && !reg.registryPaused && reg.lockedBalanceWei > 0n && reg.pendingWithdrawalWei === 0n
      );
    }
  }

  const feePayerMode: RelayerPublicStatus["feePayerMode"] = !settings.enabled || !settings.signer
    ? "SPONSORSHIP_UNAVAILABLE"
    : settings.sponsorAddress
      ? (sponsorshipEligible ? "SPONSORSHIP_AVAILABLE" : "SPONSORSHIP_UNAVAILABLE")
      : "RELAYER_FUNDED";

  return {
    enabled: settings.enabled,
    localWallet: settings.localWallet,
    configured: Boolean(settings.signer),
    relayerAddress,
    relayerBalanceWei,
    sponsorshipEligible,
    faucetEnabled,
    faucetAllowanceWei: remaining?.toString() ?? null,
    feePayerMode,
    disclaimer:
      "Relayer holds no wallet ownership or asset permissions. Per-instance rate limits are advisory only on serverless deployments."
  };
}

async function readContract<T>(
  transport: JsonRpcTransport,
  to: Address,
  abi: readonly unknown[],
  functionName: string,
  args: readonly unknown[] = []
): Promise<T> {
  const data = encodeFunctionData({ abi, functionName, args });
  const raw = await callReadOnly(transport, to, data);
  return decodeFunctionResult({ abi, functionName, data: raw }) as T;
}

export interface WalletChainInspection {
  rpcReachable: boolean;
  chainId: number | null;
  blockNumber: string | null;
  factoryConfigured: boolean;
  factoryAddress: Address | null;
  implementationAddress: Address | null;
  walletAddress: Address | null;
  predictedMatchesFactory: boolean | null;
  deployed: boolean;
  ownerVerifiedOnChain: boolean | null;
  nonce: string | null;
  nativeBalanceWei: string | null;
  erc20Configured: boolean;
  erc20Address: Address | null;
  erc20Symbol: string;
  erc20Decimals: number;
  erc20BalanceRaw: string | null;
}

export async function inspectWalletOnChain(
  transport: JsonRpcTransport,
  identity?: Partial<WalletIdentityConfig> & { explicitWallet?: Address | null }
): Promise<WalletChainInspection> {
  const factoryAddr = LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory;
  const mockUsdcAddr = LIGHTHOUSE_WEB_CONFIG.deployments.mockUsdc;

  const [chainHex, blockHex] = await Promise.all([
    transport.request<Hex>("eth_chainId"),
    transport.request<Hex>("eth_blockNumber")
  ]);
  const chainId = Number(BigInt(chainHex));
  if (chainId !== LIGHTHOUSE_WEB_CONFIG.network.chainId) {
    throw new Error("Wallet inspection requires Pharos Atlantic");
  }
  const blockNumber = BigInt(blockHex).toString();

  let implementationAddress: Address | null = null;
  let walletAddress: Address | null = identity?.explicitWallet ? getAddress(identity.explicitWallet) : null;
  let predictedMatchesFactory: boolean | null = null;
  let deployed = false;
  let ownerVerifiedOnChain: boolean | null = null;
  let nonce: string | null = null;
  let nativeBalanceWei: string | null = null;

  if (factoryAddr) {
    implementationAddress = await readContract<Address>(
      transport,
      factoryAddr,
      LIGHTHOUSE_WALLET_FACTORY_ABI,
      "implementation"
    ).catch(() => null);

    if (
      identity?.ownerPubKeyX &&
      identity?.ownerPubKeyY &&
      identity?.rpIdHash &&
      identity?.allowedOrigin &&
      identity?.userSalt &&
      implementationAddress
    ) {
      const cfg: WalletIdentityConfig = {
        ownerPubKeyX: identity.ownerPubKeyX,
        ownerPubKeyY: identity.ownerPubKeyY,
        rpIdHash: identity.rpIdHash,
        allowedOrigin: identity.allowedOrigin,
        userSalt: identity.userSalt
      };
      const localPredicted = predictLighthouseWalletAddress(
        factoryAddr,
        implementationAddress,
        cfg
      );
      const factoryPredicted = await readContract<Address>(
        transport,
        factoryAddr,
        LIGHTHOUSE_WALLET_FACTORY_ABI,
        "predictWalletAddress",
        [cfg.ownerPubKeyX, cfg.ownerPubKeyY, cfg.rpIdHash, cfg.allowedOrigin, cfg.userSalt]
      ).catch(() => null);

      walletAddress = factoryPredicted ? getAddress(factoryPredicted) : localPredicted;
      predictedMatchesFactory =
        factoryPredicted !== null &&
        getAddress(factoryPredicted).toLowerCase() === localPredicted.toLowerCase();
    }

    if (walletAddress) {
      deployed = await readContract<boolean>(
        transport,
        factoryAddr,
        LIGHTHOUSE_WALLET_FACTORY_ABI,
        "isDeployed",
        [walletAddress]
      ).catch(() => false);
    }
  }

  if (walletAddress) {
    const bal = await getBalance(transport, walletAddress, "latest").catch(() => null);
    nativeBalanceWei = bal !== null ? bal.toString() : null;

    if (deployed) {
      const [onChainNonce, ownerTuple] = await Promise.all([
        readContract<bigint>(transport, walletAddress, LIGHTHOUSE_WALLET_ABI, "nonce").catch(() => null),
        readContract<readonly [Hex, Hex]>(
          transport,
          walletAddress,
          LIGHTHOUSE_WALLET_ABI,
          "ownerPublicKey"
        ).catch(() => null)
      ]);
      nonce = onChainNonce !== null ? onChainNonce.toString() : null;
      if (ownerTuple && identity?.ownerPubKeyX && identity?.ownerPubKeyY) {
        ownerVerifiedOnChain =
          ownerTuple[0].toLowerCase() === identity.ownerPubKeyX.toLowerCase() &&
          ownerTuple[1].toLowerCase() === identity.ownerPubKeyY.toLowerCase();
      }
    }
  }

  let erc20Symbol = "MockUSDC";
  let erc20Decimals = 6;
  let erc20BalanceRaw: string | null = null;
  if (mockUsdcAddr && walletAddress) {
    const [sym, dec, tokenBal] = await Promise.all([
      readContract<string>(transport, mockUsdcAddr, ERC20_VIEW_ABI, "symbol").catch(() => "MockUSDC"),
      readContract<number>(transport, mockUsdcAddr, ERC20_VIEW_ABI, "decimals").catch(() => 6),
      readContract<bigint>(transport, mockUsdcAddr, ERC20_VIEW_ABI, "balanceOf", [
        walletAddress
      ]).catch(() => null)
    ]);
    erc20Symbol = sym;
    erc20Decimals = Number(dec);
    erc20BalanceRaw = tokenBal !== null ? tokenBal.toString() : null;
  }

  return {
    rpcReachable: true,
    chainId,
    blockNumber,
    factoryConfigured: Boolean(factoryAddr),
    factoryAddress: factoryAddr,
    implementationAddress,
    walletAddress,
    predictedMatchesFactory,
    deployed,
    ownerVerifiedOnChain,
    nonce,
    nativeBalanceWei,
    erc20Configured: Boolean(mockUsdcAddr),
    erc20Address: mockUsdcAddr,
    erc20Symbol,
    erc20Decimals,
    erc20BalanceRaw
  };
}

type RelayRequest = {
  transport: JsonRpcTransport;
  settings: RelayerEnvSettings;
  to: Address;
  data: Hex;
  gasLimit: bigint;
  useSponsored0x53?: boolean;
  deploymentWallet?: Address;
};

// Serialize the local signer's nonce check through submission within this process.
const runtime = globalThis as typeof globalThis & { lighthouseBusySigners?: Set<Address> };
const busySigners = runtime.lighthouseBusySigners ??= new Set<Address>();
async function signAndBroadcastRelayerTx(params: RelayRequest) {
  const sender = params.settings.signer?.address;
  if (!sender || busySigners.has(sender)) {
    return { ok: false, feePayerStatus: "SPONSORSHIP_UNAVAILABLE" as const, txHash: undefined,
      error: "Relay unavailable or busy. Refresh before reviewing again." };
  }
  busySigners.add(sender);
  try {
    return await sendOnce(params);
  } finally {
    busySigners.delete(sender);
  }
}

async function sendOnce(params: RelayRequest): Promise<{
  ok: boolean;
  txHash?: Hex;
  feePayerStatus: FeePayerStatus;
  error?: string;
}> {
  const signer = params.settings.signer;
  if (!params.settings.enabled || !signer) {
    return { ok: false, feePayerStatus: "SPONSORSHIP_UNAVAILABLE", error: "Relayer signer missing." };
  }
  if (params.gasLimit > params.settings.maxGasLimit) {
    return {
      ok: false,
      feePayerStatus: "SPONSORSHIP_UNAVAILABLE",
      error: `Requested gasLimit ${params.gasLimit.toString()} exceeds max ${params.settings.maxGasLimit.toString()}.`
    };
  }

  const scoped = params.settings.localWallet;
  const useFaucet = params.settings.sponsorAddress === faucet;
  if (sharedOrigin(params.settings) && !useFaucet) {
    return { ok: false, feePayerStatus: "SPONSORSHIP_UNAVAILABLE", error: "FaucetSponsor required." };
  }
  const scopedDeploy = useFaucet && !!scoped && params.deploymentWallet === scoped &&
    params.to === LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory;
  if ((scoped && !scopedDeploy && getAddress(params.to) !== scoped) ||
      (params.useSponsored0x53 && !params.settings.sponsorAddress) ||
      await getRpcChainId(params.transport) !== 688689n) {
    return { ok: false, feePayerStatus: "SPONSORSHIP_UNAVAILABLE", error: "Outside local relay scope." };
  }
  const [nonce, gasPriceHex, relayerBal, pending] = await Promise.all([
    getTransactionCount(params.transport, signer.address, "latest"),
    params.transport.request<Hex>("eth_gasPrice"),
    getBalance(params.transport, signer.address, "latest"),
    getTransactionCount(params.transport, signer.address, "pending")
  ]);

  const maxFeePerGas = BigInt(gasPriceHex);
  if (nonce !== pending || maxFeePerGas <= 0n || ((scoped || useFaucet) && maxFeePerGas > 10_000_000_000n)) {
    return { ok: false, feePayerStatus: "SPONSORSHIP_UNAVAILABLE",
      error: "Pending relayer transaction or gas price outside relay limits." };
  }
  const maxPriorityFeePerGas = maxFeePerGas >= 1_000_000_000n ? 1_000_000_000n : maxFeePerGas;
  const requiredWei = params.gasLimit * maxFeePerGas;

  let feePayerStatus: FeePayerStatus = "RELAYER_FUNDED";
  let rawTx: Hex;
  let expectedTxHash: Hex;

  if ((useFaucet || params.useSponsored0x53) && params.settings.sponsorAddress) {
    if (!useFaucet) {
      const reg = await readSponsorRegistryAccount(
        params.transport, LIGHTHOUSE_WEB_CONFIG.protocol.sponsorRegistry, params.settings.sponsorAddress
      ).catch(() => null);
      if (!reg || reg.registryPaused || reg.pendingWithdrawalWei > 0n || reg.lockedBalanceWei < requiredWei) {
        return {
          ok: false,
          feePayerStatus: "SPONSORSHIP_UNAVAILABLE",
          error: "Configured sponsor vault is unavailable. No transaction sent."
        };
      }
    }

    const req0x53 = buildSponsoredTransactionRequest({
      chainId: BigInt(LIGHTHOUSE_WEB_CONFIG.network.chainId),
      nonce,
      maxPriorityFeePerGas,
      maxFeePerGas,
      gasLimit: params.gasLimit,
      to: params.to,
      value: 0n,
      data: params.data,
      payer: params.settings.sponsorAddress,
      payerData: "0x"
    });
    let request = req0x53;
    if (useFaucet) {
      try {
        request = await previewFaucet(params.transport, signer.address, req0x53);
      } catch (err) {
        return { ok: false, feePayerStatus: "SPONSORSHIP_UNAVAILABLE",
          error: err instanceof SponsorshipDenied ? err.message : "Could not verify FaucetSponsor. No transaction sent." };
      }
    }
    if (params.settings.sharedLocal) {
      const error = reserveRelayFee(params.deploymentWallet ?? params.to, request.gasLimit * request.maxFeePerGas);
      if (error) return { ok: false, feePayerStatus: "SPONSORSHIP_UNAVAILABLE", error };
    }
    const signed0x53 = await signSponsoredTransaction(request, signer);
    rawTx = signed0x53.rawTx;
    expectedTxHash = signed0x53.txHash;
    if (params.settings.hostedOrigin) {
      const error = await reserveHostedFee(signer.address, params.deploymentWallet ?? params.to,
        nonce, request.gasLimit * request.maxFeePerGas, expectedTxHash);
      if (error) return { ok: false, feePayerStatus: "SPONSORSHIP_UNAVAILABLE", error };
    }
    feePayerStatus = "SPONSORSHIP_REQUESTED";
  } else {
    if (relayerBal < requiredWei) {
      return {
        ok: false,
        feePayerStatus: "RELAYER_FUNDED",
        error: `Insufficient relayer PHRS balance (${relayerBal.toString()} < ${requiredWei.toString()} wei).`
      };
    }
    const unsigned = {
      chainId: LIGHTHOUSE_WEB_CONFIG.network.chainId,
      nonce: Number(nonce),
      maxPriorityFeePerGas,
      maxFeePerGas,
      gas: params.gasLimit,
      to: params.to,
      value: 0n,
      data: params.data,
      type: "eip1559" as const
    };
    const digest = keccak256(serializeTransaction(unsigned));
    const sig = await signer.signDigest(digest);
    rawTx = serializeTransaction(unsigned, {
      r: `0x${sig.r.toString(16).padStart(64, "0")}` as Hex,
      s: `0x${sig.s.toString(16).padStart(64, "0")}` as Hex,
      yParity: sig.yParity
    });
    expectedTxHash = keccak256(rawTx);
  }

  const outcome = await submitRawSponsoredTransaction(params.transport, rawTx, expectedTxHash);
  if (outcome.status !== "BROADCASTED") {
    return {
      ok: false,
      txHash: outcome.status === "AMBIGUOUS_SUBMISSION" ? outcome.expectedTxHash : undefined,
      feePayerStatus:
        outcome.status === "AMBIGUOUS_SUBMISSION"
          ? "FEE_ATTRIBUTION_INCONCLUSIVE"
          : feePayerStatus,
      error: "The relay could not confirm submission. Check the original transaction before retrying."
    };
  }

  return { ok: true, txHash: outcome.txHash, feePayerStatus };
}

async function matchesWalletSite(transport: JsonRpcTransport, wallet: Address, factory: Address, site: string) {
  const [creator, origin, rp] = await Promise.all([
    readContract<Address>(transport, wallet, LIGHTHOUSE_WALLET_ABI, "factory"),
    readContract<string>(transport, wallet, LIGHTHOUSE_WALLET_ABI, "allowedOrigin"),
    readContract<Hex>(transport, wallet, LIGHTHOUSE_WALLET_ABI, "rpIdHash")
  ]);
  return creator === getAddress(factory) && origin === site && rp === computeRpIdHash(new URL(site).hostname);
}

// GasKey relays only pay for these two owner methods. Sponsorship of subsequent
// agent actions is an independent registry decision.
export async function relayGasKey(
  transport: JsonRpcTransport,
  settings: RelayerEnvSettings,
  body: Record<string, unknown>,
  now = BigInt(Math.floor(Date.now() / 1000))
) {
  const { walletFactory, gasKeyRegistry } = LIGHTHOUSE_WEB_CONFIG.deployments;
  const chainId = LIGHTHOUSE_WEB_CONFIG.network.chainId;
  if (!settings.enabled || !settings.signer || !walletFactory || !gasKeyRegistry ||
      body.chainId !== chainId || typeof body.walletAddress !== "string" ||
      !isAddress(body.walletAddress) || !isHex(body.gasKeyCalldata)) {
    throw new Error("Invalid GasKey request or unavailable relayer.");
  }
  const wallet = getAddress(body.walletAddress);
  if (settings.localWallet && wallet !== settings.localWallet) throw new Error("Wallet outside relay scope.");
  const relayer = settings.signer.address;
  const decoded = decodeFunctionData({ abi: LIGHTHOUSE_WALLET_ABI, data: body.gasKeyCalldata });
  let action: Approval;
  let assertion: WebAuthnAssertion;
  let digestMethod: string;
  let digestArgs: readonly unknown[];
  if (decoded.functionName === "authorizeGasKey") {
    const [createParams, opNonce, deadline, allowedRelayer, signature] = decoded.args;
    action = { kind: "authorize", walletAddress: wallet, createParams, opNonce, deadline, allowedRelayer };
    assertion = signature;
    digestMethod = "getCreateGasKeyDigest";
    digestArgs = [createParams, opNonce, deadline, allowedRelayer];
  } else if (decoded.functionName === "revokeGasKey") {
    const [grantId, expectedAuthVersion, opNonce, deadline, allowedRelayer, signature] = decoded.args;
    action = { kind: "revoke", walletAddress: wallet, grantId, expectedAuthVersion, opNonce, deadline, allowedRelayer };
    assertion = signature;
    digestMethod = "getRevokeGasKeyDigest";
    digestArgs = [grantId, expectedAuthVersion, opNonce, deadline, allowedRelayer];
  } else {
    throw new Error("Unsupported GasKey method.");
  }
  if (action.allowedRelayer !== getAddress(relayer) || action.deadline <= now ||
      action.deadline > now + 600n || calldataFor(action, assertion) !== body.gasKeyCalldata) {
    throw new Error("Invalid relayer, deadline or encoding.");
  }
  if (Number(await getRpcChainId(transport)) !== chainId) throw new Error("Wrong network.");
  // Factory.isDeployed checks only code length. Require the exact proxy runtime.
  const [implementation, runtime] = await Promise.all([
    readContract<Address>(transport, walletFactory, LIGHTHOUSE_WALLET_FACTORY_ABI, "implementation"),
    getCode(transport, wallet)
  ]);
  if (runtime.toLowerCase() !== "0x" + buildEip1167InitCode(implementation).slice(22)) {
    throw new Error("Untrusted wallet.");
  }
  const site = sharedOrigin(settings);
  if (site && !await matchesWalletSite(transport, wallet, walletFactory, site)) {
    throw new Error("Use a Lighthouse wallet registered on this site.");
  }
  const [nonce, registry, digest] = await Promise.all([
    readContract<bigint>(transport, wallet, LIGHTHOUSE_WALLET_ABI, "nonce"),
    readContract<Address>(transport, wallet, LIGHTHOUSE_WALLET_ABI, "gasKeyRegistry"),
    readContract<Hex>(transport, wallet, LIGHTHOUSE_WALLET_ABI, digestMethod, digestArgs)
  ]);
  if (nonce !== action.opNonce || registry !== getAddress(gasKeyRegistry) || digest !== digestFor(action)) {
    throw new Error("Stale or mismatched GasKey approval.");
  }
  const data = body.gasKeyCalldata;
  // The wallet checks the signature and the registry checks revocation/version and policy bounds.
  const simulation = await callReadOnly(transport, wallet, data, relayer);
  const grantId = action.kind === "authorize"
    ? decodeFunctionResult({ abi: LIGHTHOUSE_WALLET_ABI, functionName: "authorizeGasKey", data: simulation })
    : action.grantId;
  const result = await signAndBroadcastRelayerTx({
    transport, settings, to: wallet, data,
    useSponsored0x53: body.preferSponsored === true,
    gasLimit: action.kind === "authorize" ? 950_000n : 450_000n
  });
  return { ...result, grantId };
}

export async function validateAndRelayDeployWallet(params: {
  transport: JsonRpcTransport;
  settings: RelayerEnvSettings;
  trustedFactoryAddress: Address | null;
  expectedChainId: number;
  body: {
    chainId?: number;
    factoryAddress?: Address;
    ownerPubKeyX?: Hex;
    ownerPubKeyY?: Hex;
    rpIdHash?: Hex;
    allowedOrigin?: string;
    userSalt?: Hex;
    activationDeadline?: number;
    assertion?: WebAuthnAssertion;
    preferSponsored?: boolean;
  };
}): Promise<{
  ok: boolean;
  status: number;
  code?: string;
  txHash?: Hex;
  walletAddress?: Address;
  feePayerStatus?: FeePayerStatus;
  error?: string;
}> {
  if (params.settings.localWallet && params.settings.sponsorAddress !== faucet) {
    return { ok: false, status: 403, code: "DEPLOY_DISABLED", error: "Local relay only serves an existing wallet." };
  }
  if (!params.trustedFactoryAddress) {
    return {
      ok: false,
      status: 400,
      code: "FACTORY_NOT_CONFIGURED",
      error: "LighthouseWalletFactory is not deployed/configured."
    };
  }
  const { body } = params;
  if (Number(body.chainId) !== params.expectedChainId) {
    return { ok: false, status: 400, code: "WRONG_CHAIN_ID", error: "Chain ID mismatch." };
  }
  if (
    !body.factoryAddress ||
    !isAddress(body.factoryAddress, { strict: false }) ||
    getAddress(body.factoryAddress).toLowerCase() !== params.trustedFactoryAddress.toLowerCase()
  ) {
    return { ok: false, status: 400, code: "UNTRUSTED_FACTORY", error: "Untrusted wallet factory." };
  }
  if (
    !body.ownerPubKeyX ||
    !body.ownerPubKeyY ||
    !isHex(body.ownerPubKeyX) ||
    !isHex(body.ownerPubKeyY) ||
    !isValidP256PublicKey(body.ownerPubKeyX, body.ownerPubKeyY)
  ) {
    return { ok: false, status: 400, code: "INVALID_P256_KEY", error: "Invalid P-256 public key." };
  }
  if (!body.rpIdHash || !isHex(body.rpIdHash) || size(body.rpIdHash) !== 32) {
    return { ok: false, status: 400, code: "INVALID_RP_ID_HASH", error: "Invalid rpIdHash." };
  }
  if (!body.userSalt || !isHex(body.userSalt) || size(body.userSalt) !== 32) {
    return { ok: false, status: 400, code: "INVALID_SALT", error: "Invalid 32-byte userSalt." };
  }
  if (!body.allowedOrigin || body.allowedOrigin.length > 256) {
    return { ok: false, status: 400, code: "INVALID_ORIGIN", error: "Invalid allowedOrigin." };
  }

  const identity: WalletIdentityConfig = {
    ownerPubKeyX: body.ownerPubKeyX,
    ownerPubKeyY: body.ownerPubKeyY,
    rpIdHash: body.rpIdHash,
    allowedOrigin: body.allowedOrigin,
    userSalt: body.userSalt
  };

  const predicted = await readContract<Address>(
    params.transport,
    params.trustedFactoryAddress,
    LIGHTHOUSE_WALLET_FACTORY_ABI,
    "predictWalletAddress",
    [
      identity.ownerPubKeyX,
      identity.ownerPubKeyY,
      identity.rpIdHash,
      identity.allowedOrigin,
      identity.userSalt
    ]
  ).catch(() => null);

  if (!predicted) {
    return {
      ok: false,
      status: 502,
      code: "FACTORY_READ_FAILED",
      error: "Unable to predict deterministic wallet address from factory."
    };
  }

  if (params.settings.localWallet && (getAddress(predicted) !== params.settings.localWallet ||
      identity.allowedOrigin !== "http://localhost:3000")) {
    return { ok: false, status: 403, code: "WALLET_OUT_OF_SCOPE", error: "Wallet outside relay scope." };
  }

  const site = sharedOrigin(params.settings);
  if (site) {
    const deadline = body.activationDeadline;
    const now = Math.floor(Date.now() / 1000);
    const signer = params.settings.signer;
    if (!signer || !deadline || !Number.isSafeInteger(deadline) || deadline <= now || deadline > now + 300 ||
        !body.assertion || identity.allowedOrigin !== site ||
        identity.rpIdHash !== computeRpIdHash(new URL(site).hostname)) {
      return { ok: false, status: 403, code: "ACTIVATION_REQUIRED", error: "Confirm activation with your passkey." };
    }
    const challenge = activationChallenge(params.expectedChainId, params.trustedFactoryAddress, signer.address, identity, deadline);
    const verifier = await readContract<Address>(params.transport, params.trustedFactoryAddress,
      LIGHTHOUSE_WALLET_FACTORY_ABI, "verifier").catch(() => null);
    const valid = verifier && await readContract<boolean>(params.transport, verifier, WEBAUTHN_VERIFIER_ABI,
      "verifyAssertion", [challenge, body.assertion, identity.ownerPubKeyX, identity.ownerPubKeyY,
        identity.rpIdHash, identity.allowedOrigin]).catch(() => false);
    if (!valid) return { ok: false, status: 403, code: "INVALID_ACTIVATION", error: "Could not verify the activation passkey." };
  }

  const alreadyDeployed = await readContract<boolean>(
    params.transport,
    params.trustedFactoryAddress,
    LIGHTHOUSE_WALLET_FACTORY_ABI,
    "isDeployed",
    [predicted]
  ).catch(() => null);
  if (alreadyDeployed === null) {
    return { ok: false, status: 502, code: "FACTORY_READ_FAILED", error: "Could not check deployment." };
  }

  if (alreadyDeployed) {
    return {
      ok: false,
      status: 409,
      code: "ALREADY_DEPLOYED",
      walletAddress: predicted,
      error: "Smart wallet is already deployed."
    };
  }

  const calldata = encodeCreateWalletCalldata(identity);
  try {
    await callReadOnly(
      params.transport,
      params.trustedFactoryAddress,
      calldata,
      params.settings.signer?.address
    );
  } catch (err) {
    return {
      ok: false,
      status: 400,
      code: "SIMULATION_FAILED",
      error: `Factory deploy simulation reverted: ${err instanceof Error ? err.message : String(err)}`
    };
  }

  const sent = await signAndBroadcastRelayerTx({
    transport: params.transport,
    settings: params.settings,
    to: params.trustedFactoryAddress,
    data: calldata,
    deploymentWallet: predicted,
    gasLimit: 550_000n,
    useSponsored0x53: body.preferSponsored === true
  });

  if (!sent.txHash) {
    return {
      ok: false,
      status: 502,
      code: "RELAY_BROADCAST_FAILED",
      feePayerStatus: sent.feePayerStatus,
      error: sent.error
    };
  }

  return {
    ok: true,
    status: sent.ok ? 200 : 202,
    txHash: sent.txHash,
    walletAddress: predicted,
    feePayerStatus: sent.feePayerStatus
  };
}

export async function validateAndRelayOwnerOperation(params: {
  transport: JsonRpcTransport;
  settings: RelayerEnvSettings;
  trustedFactoryAddress: Address | null;
  expectedChainId: number;
  nowSeconds?: bigint;
  body: {
    chainId?: number;
    walletAddress?: Address;
    operation?: {
      kind?: number;
      target?: Address;
      recipient?: Address;
      value?: string;
      data?: Hex;
      nonce?: string;
      deadline?: string;
      allowedRelayer?: Address;
    };
    assertion?: WebAuthnAssertion;
    preferSponsored?: boolean;
  };
}): Promise<{
  ok: boolean;
  status: number;
  code?: string;
  txHash?: Hex;
  feePayerStatus?: FeePayerStatus;
  error?: string;
}> {
  if (!params.trustedFactoryAddress) {
    return {
      ok: false,
      status: 400,
      code: "FACTORY_NOT_CONFIGURED",
      error: "LighthouseWalletFactory is not configured."
    };
  }

  const { body } = params;
  if (Number(body.chainId) !== params.expectedChainId) {
    return { ok: false, status: 400, code: "WRONG_CHAIN_ID", error: "Chain ID mismatch." };
  }
  if (!body.walletAddress || !isAddress(body.walletAddress, { strict: false })) {
    return { ok: false, status: 400, code: "INVALID_WALLET", error: "Invalid walletAddress." };
  }
  const wallet = getAddress(body.walletAddress);

  if (params.settings.localWallet && wallet !== params.settings.localWallet) {
    return { ok: false, status: 403, code: "WALLET_OUT_OF_SCOPE", error: "Wallet outside relay scope." };
  }
  const isDeployed = await readContract<boolean>(
    params.transport,
    params.trustedFactoryAddress,
    LIGHTHOUSE_WALLET_FACTORY_ABI,
    "isDeployed",
    [wallet]
  ).catch(() => false);
  if (!isDeployed) {
    return {
      ok: false,
      status: 400,
      code: "WALLET_NOT_DEPLOYED",
      error: "Smart wallet is not deployed via the trusted factory."
    };
  }

  const rawOp = body.operation;
  if (
    !rawOp ||
    (rawOp.kind !== OperationKind.NATIVE_TRANSFER && rawOp.kind !== OperationKind.ERC20_TRANSFER)
  ) {
    return {
      ok: false,
      status: 400,
      code: "UNSUPPORTED_OPERATION_KIND",
      error: "Relayer accepts NATIVE_TRANSFER or ERC20_TRANSFER only."
    };
  }
  if (
    !rawOp.target ||
    !rawOp.recipient ||
    !rawOp.allowedRelayer ||
    !isAddress(rawOp.target, { strict: false }) ||
    !isAddress(rawOp.recipient, { strict: false }) ||
    !isAddress(rawOp.allowedRelayer, { strict: false })
  ) {
    return { ok: false, status: 400, code: "INVALID_OPERATION_ADDRESS", error: "Invalid operation addresses." };
  }

  let op: OwnerOperation;
  try {
    op = {
      kind: rawOp.kind,
      target: getAddress(rawOp.target),
      recipient: getAddress(rawOp.recipient),
      value: BigInt(rawOp.value ?? "0"),
      data: (rawOp.data ?? "0x") as Hex,
      nonce: BigInt(rawOp.nonce ?? "0"),
      deadline: BigInt(rawOp.deadline ?? "0"),
      allowedRelayer: getAddress(rawOp.allowedRelayer)
    };
  } catch {
    return { ok: false, status: 400, code: "INVALID_NUMERIC_FIELD", error: "Invalid bigint fields in operation." };
  }

  const nowSec = params.nowSeconds ?? BigInt(Math.floor(Date.now() / 1000));
  if (op.deadline <= nowSec || ((sharedOrigin(params.settings) || params.settings.localWallet) && op.deadline > nowSec + 600n)) {
    return { ok: false, status: 400, code: "EXPIRED_DEADLINE", error: "Operation deadline has expired." };
  }

  const relayerAddr = params.settings.signer?.address;
  if (
    relayerAddr &&
    (sharedOrigin(params.settings) || params.settings.localWallet || op.allowedRelayer !== ZERO_ADDRESS) &&
    op.allowedRelayer.toLowerCase() !== relayerAddr.toLowerCase()
  ) {
    return {
      ok: false,
      status: 400,
      code: "ALLOWED_RELAYER_MISMATCH",
      error: "Operation is bound to a different allowedRelayer."
    };
  }

  if (params.settings.sponsorAddress === faucet) {
    const implementation = await readContract<Address>(params.transport, params.trustedFactoryAddress,
      LIGHTHOUSE_WALLET_FACTORY_ABI, "implementation");
    const runtime = await getCode(params.transport, wallet);
    if (runtime.toLowerCase() !== "0x" + buildEip1167InitCode(implementation).slice(22)) {
      return { ok: false, status: 403, code: "UNTRUSTED_WALLET", error: "Wallet implementation mismatch." };
    }
  }
  const site = sharedOrigin(params.settings);
  if (site && !await matchesWalletSite(params.transport, wallet, params.trustedFactoryAddress, site)) {
    return { ok: false, status: 403, code: "UNTRUSTED_WALLET", error: "Use a Lighthouse wallet registered on this site." };
  }
  const onChainNonce = await readContract<bigint>(
    params.transport,
    wallet,
    LIGHTHOUSE_WALLET_ABI,
    "nonce"
  ).catch(() => null);

  if (onChainNonce === null || op.nonce !== onChainNonce) {
    return {
      ok: false,
      status: 400,
      code: "NONCE_MISMATCH",
      error: `Operation nonce ${op.nonce.toString()} does not match on-chain wallet nonce ${onChainNonce?.toString() ?? "unknown"}.`
    };
  }

  if (!body.assertion) {
    return { ok: false, status: 400, code: "MISSING_ASSERTION", error: "WebAuthn assertion missing." };
  }

  const localDigest = computeOwnerOperationDigest(BigInt(params.expectedChainId), wallet, op);
  const chainDigest = await readContract<Hex>(
    params.transport,
    wallet,
    LIGHTHOUSE_WALLET_ABI,
    "getOperationDigest",
    [op]
  ).catch(() => null);

  if (!chainDigest || chainDigest.toLowerCase() !== localDigest.toLowerCase()) {
    return {
      ok: false,
      status: 400,
      code: "DIGEST_MISMATCH",
      error: "Local EIP-712 operation digest did not match wallet contract digest."
    };
  }

  let calldata: Hex;
  try {
    calldata = encodeExecuteWithPasskeyCalldata(op, body.assertion);
  } catch (err) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_CALLDATA_OR_SIGNATURE",
      error: err instanceof Error ? err.message : "Invalid operation/assertion encoding."
    };
  }

  try {
    await callReadOnly(params.transport, wallet, calldata, relayerAddr);
  } catch (err) {
    return {
      ok: false,
      status: 400,
      code: "SIMULATION_FAILED",
      error: `Passkey execution simulation reverted: ${err instanceof Error ? err.message : String(err)}`
    };
  }

  const sent = await signAndBroadcastRelayerTx({
    transport: params.transport,
    settings: params.settings,
    to: wallet,
    data: calldata,
    gasLimit: 450_000n,
    useSponsored0x53: body.preferSponsored === true
  });

  if (!sent.txHash) {
    return {
      ok: false,
      status: 502,
      code: "RELAY_BROADCAST_FAILED",
      feePayerStatus: sent.feePayerStatus,
      error: sent.error
    };
  }

  return {
    ok: true,
    status: sent.ok ? 200 : 202,
    txHash: sent.txHash,
    feePayerStatus: sent.feePayerStatus
  };
}

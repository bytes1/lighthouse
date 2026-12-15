import {
  type Address,
  type Hex,
  concatHex,
  encodeAbiParameters,
  fromRlp,
  getAddress,
  hexToBigInt,
  isAddress,
  isHex,
  keccak256,
  recoverAddress,
  size,
  toRlp
} from "viem";
import { privateKeyToAddress, sign } from "viem/accounts";

export const TX_TYPE_SPONSORED = "0x53" as const;
export const PAYER_AUTHORIZATION_MAGIC = "0x00" as const;
export const ZERO_ADDRESS: Address = "0x0000000000000000000000000000000000000000";

const UINT64_MAX = 0xffffffffffffffffn;
const UINT256_MAX = (1n << 256n) - 1n;
export const SECP256K1_N =
  0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
export const SECP256K1_HALF_N = SECP256K1_N / 2n;

export interface AccessListEntry {
  address: Address;
  storageKeys: Hex[];
}

export interface SponsoredTxRequest {
  chainId: bigint;
  nonce: bigint;
  maxPriorityFeePerGas: bigint;
  maxFeePerGas: bigint;
  gasLimit: bigint;
  to: Address | null;
  value: bigint;
  data: Hex;
  accessList: AccessListEntry[];
  payer: Address;
  payerData: Hex;
}

export interface SignedSponsoredTx extends SponsoredTxRequest {
  yParity: 0 | 1;
  r: bigint;
  s: bigint;
}

export interface EoaPayerDigestInput {
  chainId: bigint;
  sender: Address;
  nonce: bigint;
  maxPriorityFeePerGas: bigint;
  maxFeePerGas: bigint;
  gasLimit: bigint;
}

/**
 * Encodes a non-negative integer as a minimal big-endian byte string for RLP.
 * Zero encodes to empty bytes ("0x"), matching Ethereum RLP scalar rules.
 */
export function encodeMinimalUint(value: bigint, fieldName: string, max: bigint = UINT256_MAX): Hex {
  if (value < 0n || value > max) {
    throw new Error(`${fieldName} out of range: ${value.toString()}`);
  }
  if (value === 0n) {
    return "0x";
  }
  const raw = value.toString(16);
  const evenHex = raw.length % 2 === 1 ? `0${raw}` : raw;
  return `0x${evenHex}`;
}

export function decodeMinimalUint(hex: Hex, fieldName: string, max: bigint = UINT256_MAX): bigint {
  if (!isHex(hex)) {
    throw new Error(`${fieldName} is not valid hex`);
  }
  if (hex === "0x") {
    return 0n;
  }
  const body = hex.slice(2);
  if (body.length % 2 !== 0) {
    throw new Error(`${fieldName} RLP scalar has odd hex length`);
  }
  if (body.startsWith("00")) {
    throw new Error(`${fieldName} RLP scalar has non-canonical leading zero byte`);
  }
  const val = hexToBigInt(hex);
  if (val > max) {
    throw new Error(`${fieldName} exceeds maximum allowed value`);
  }
  return val;
}

function normalizeAddress(addr: string, fieldName: string, allowZero: boolean): Address {
  if (!isAddress(addr, { strict: false })) {
    throw new Error(`${fieldName} is not a valid 20-byte address`);
  }
  const normalized = getAddress(addr);
  if (!allowZero && normalized === ZERO_ADDRESS) {
    throw new Error(`${fieldName} must not be the zero address`);
  }
  return normalized;
}

function encodeToField(to: Address | null): Hex {
  if (to === null) {
    return "0x";
  }
  return normalizeAddress(to, "to", true).toLowerCase() as Hex;
}

function encodeAccessList(accessList: AccessListEntry[]): [Hex, Hex[]][] {
  return accessList.map((entry, idx) => {
    const addr = normalizeAddress(entry.address, `accessList[${idx}].address`, true).toLowerCase() as Hex;
    const keys = entry.storageKeys.map((key, kIdx) => {
      if (!isHex(key) || size(key) !== 32) {
        throw new Error(`accessList[${idx}].storageKeys[${kIdx}] must be 32 bytes`);
      }
      return key.toLowerCase() as Hex;
    });
    return [addr, keys];
  });
}

function normalizeDataHex(hex: Hex, fieldName: string): Hex {
  if (!isHex(hex)) {
    throw new Error(`${fieldName} must be valid hex`);
  }
  if ((hex.length - 2) % 2 !== 0) {
    throw new Error(`${fieldName} must have even hex length`);
  }
  return hex.toLowerCase() as Hex;
}

export function validateSponsoredTxFields(tx: SponsoredTxRequest): void {
  encodeMinimalUint(tx.chainId, "chainId", UINT64_MAX);
  encodeMinimalUint(tx.nonce, "nonce", UINT64_MAX);
  encodeMinimalUint(tx.maxPriorityFeePerGas, "maxPriorityFeePerGas", UINT64_MAX);
  encodeMinimalUint(tx.maxFeePerGas, "maxFeePerGas", UINT64_MAX);
  encodeMinimalUint(tx.gasLimit, "gasLimit", UINT64_MAX);
  if (tx.maxFeePerGas < tx.maxPriorityFeePerGas) {
    throw new Error("maxFeePerGas must be >= maxPriorityFeePerGas");
  }
  encodeToField(tx.to);
  encodeMinimalUint(tx.value, "value", UINT256_MAX);
  normalizeDataHex(tx.data, "data");
  encodeAccessList(tx.accessList);
  normalizeAddress(tx.payer, "payer", false);
  normalizeDataHex(tx.payerData, "payerData");
}

export function validateEcdsaSignature(yParity: number, r: bigint, s: bigint, label: string): void {
  if (yParity !== 0 && yParity !== 1) {
    throw new Error(`${label} yParity must be 0 or 1`);
  }
  if (r <= 0n || r >= SECP256K1_N) {
    throw new Error(`${label} r out of secp256k1 range`);
  }
  if (s <= 0n || s > SECP256K1_HALF_N) {
    throw new Error(`${label} s violates EIP-2 low-s constraint`);
  }
}

export function computePayerDigest(input: EoaPayerDigestInput): Hex {
  const sender = normalizeAddress(input.sender, "sender", false).toLowerCase() as Hex;
  const rlpPayload = toRlp([
    encodeMinimalUint(input.chainId, "chainId", UINT64_MAX),
    sender,
    encodeMinimalUint(input.nonce, "nonce", UINT64_MAX),
    encodeMinimalUint(input.maxPriorityFeePerGas, "maxPriorityFeePerGas", UINT64_MAX),
    encodeMinimalUint(input.maxFeePerGas, "maxFeePerGas", UINT64_MAX),
    encodeMinimalUint(input.gasLimit, "gasLimit", UINT64_MAX)
  ]);
  return keccak256(concatHex([TX_TYPE_SPONSORED, PAYER_AUTHORIZATION_MAGIC, rlpPayload]));
}

export function computeSenderDigest(tx: SponsoredTxRequest): Hex {
  validateSponsoredTxFields(tx);
  const rlpPayload = toRlp([
    encodeMinimalUint(tx.chainId, "chainId", UINT64_MAX),
    encodeMinimalUint(tx.nonce, "nonce", UINT64_MAX),
    encodeMinimalUint(tx.maxPriorityFeePerGas, "maxPriorityFeePerGas", UINT64_MAX),
    encodeMinimalUint(tx.maxFeePerGas, "maxFeePerGas", UINT64_MAX),
    encodeMinimalUint(tx.gasLimit, "gasLimit", UINT64_MAX),
    encodeToField(tx.to),
    encodeMinimalUint(tx.value, "value", UINT256_MAX),
    normalizeDataHex(tx.data, "data"),
    encodeAccessList(tx.accessList),
    normalizeAddress(tx.payer, "payer", false).toLowerCase() as Hex,
    normalizeDataHex(tx.payerData, "payerData")
  ]);
  return keccak256(concatHex([TX_TYPE_SPONSORED, rlpPayload]));
}

export function serializeSponsoredTransaction(tx: SignedSponsoredTx): Hex {
  validateSponsoredTxFields(tx);
  validateEcdsaSignature(tx.yParity, tx.r, tx.s, "sender");

  const rlpPayload = toRlp([
    encodeMinimalUint(tx.chainId, "chainId", UINT64_MAX),
    encodeMinimalUint(tx.nonce, "nonce", UINT64_MAX),
    encodeMinimalUint(tx.maxPriorityFeePerGas, "maxPriorityFeePerGas", UINT64_MAX),
    encodeMinimalUint(tx.maxFeePerGas, "maxFeePerGas", UINT64_MAX),
    encodeMinimalUint(tx.gasLimit, "gasLimit", UINT64_MAX),
    encodeToField(tx.to),
    encodeMinimalUint(tx.value, "value", UINT256_MAX),
    normalizeDataHex(tx.data, "data"),
    encodeAccessList(tx.accessList),
    normalizeAddress(tx.payer, "payer", false).toLowerCase() as Hex,
    normalizeDataHex(tx.payerData, "payerData"),
    encodeMinimalUint(BigInt(tx.yParity), "yParity", 1n),
    encodeMinimalUint(tx.r, "r", SECP256K1_N - 1n),
    encodeMinimalUint(tx.s, "s", SECP256K1_HALF_N)
  ]);

  return concatHex([TX_TYPE_SPONSORED, rlpPayload]);
}

export function decodeSponsoredTransaction(rawTx: Hex): SignedSponsoredTx {
  if (!isHex(rawTx) || size(rawTx) < 2) {
    throw new Error("Raw transaction must be non-empty hex");
  }
  const normalized = rawTx.toLowerCase() as Hex;
  if (!normalized.startsWith(TX_TYPE_SPONSORED)) {
    throw new Error(`Invalid transaction type byte: expected ${TX_TYPE_SPONSORED}`);
  }

  const rlpBytes = `0x${normalized.slice(4)}` as Hex;
  const decoded = fromRlp(rlpBytes, "hex");
  if (!Array.isArray(decoded) || decoded.length !== 14) {
    throw new Error(
      `Invalid 0x53 RLP payload: expected 14 fields, got ${Array.isArray(decoded) ? decoded.length : typeof decoded}`
    );
  }

  const [
    chainIdHex,
    nonceHex,
    maxPriorityHex,
    maxFeeHex,
    gasLimitHex,
    toHexField,
    valueHex,
    dataHex,
    accessListRaw,
    payerHex,
    payerDataHex,
    yParityHex,
    rHex,
    sHex
  ] = decoded;

  for (const [name, item] of [
    ["chainId", chainIdHex],
    ["nonce", nonceHex],
    ["maxPriorityFeePerGas", maxPriorityHex],
    ["maxFeePerGas", maxFeeHex],
    ["gasLimit", gasLimitHex],
    ["to", toHexField],
    ["value", valueHex],
    ["data", dataHex],
    ["payer", payerHex],
    ["payerData", payerDataHex],
    ["yParity", yParityHex],
    ["r", rHex],
    ["s", sHex]
  ] as const) {
    if (typeof item !== "string") {
      throw new Error(`${name} must be an RLP byte string`);
    }
  }

  if (!Array.isArray(accessListRaw)) {
    throw new Error("accessList must be an RLP list");
  }

  const accessList: AccessListEntry[] = accessListRaw.map((tuple, idx) => {
    if (!Array.isArray(tuple) || tuple.length !== 2) {
      throw new Error(`accessList[${idx}] must be a 2-tuple`);
    }
    const [addr, keys] = tuple;
    if (typeof addr !== "string" || size(addr as Hex) !== 20) {
      throw new Error(`accessList[${idx}].address must be 20 bytes`);
    }
    if (!Array.isArray(keys)) {
      throw new Error(`accessList[${idx}].storageKeys must be a list`);
    }
    return {
      address: getAddress(addr),
      storageKeys: keys.map((k, kIdx) => {
        if (typeof k !== "string" || size(k as Hex) !== 32) {
          throw new Error(`accessList[${idx}].storageKeys[${kIdx}] must be 32 bytes`);
        }
        return k as Hex;
      })
    };
  });

  if (toHexField !== "0x" && size(toHexField as Hex) !== 20) {
    throw new Error("to must be empty or 20 bytes");
  }
  if (size(payerHex as Hex) !== 20) {
    throw new Error("payer must be exactly 20 bytes");
  }

  const yParityNum = Number(decodeMinimalUint(yParityHex as Hex, "yParity", 1n));
  if (yParityNum !== 0 && yParityNum !== 1) {
    throw new Error("yParity must be 0 or 1");
  }

  const tx: SignedSponsoredTx = {
    chainId: decodeMinimalUint(chainIdHex as Hex, "chainId", UINT64_MAX),
    nonce: decodeMinimalUint(nonceHex as Hex, "nonce", UINT64_MAX),
    maxPriorityFeePerGas: decodeMinimalUint(maxPriorityHex as Hex, "maxPriorityFeePerGas", UINT64_MAX),
    maxFeePerGas: decodeMinimalUint(maxFeeHex as Hex, "maxFeePerGas", UINT64_MAX),
    gasLimit: decodeMinimalUint(gasLimitHex as Hex, "gasLimit", UINT64_MAX),
    to: toHexField === "0x" ? null : getAddress(toHexField as string),
    value: decodeMinimalUint(valueHex as Hex, "value", UINT256_MAX),
    data: dataHex as Hex,
    accessList,
    payer: normalizeAddress(payerHex as string, "payer", false),
    payerData: payerDataHex as Hex,
    yParity: yParityNum as 0 | 1,
    r: decodeMinimalUint(rHex as Hex, "r", SECP256K1_N - 1n),
    s: decodeMinimalUint(sHex as Hex, "s", SECP256K1_HALF_N)
  };

  validateSponsoredTxFields(tx);
  validateEcdsaSignature(tx.yParity, tx.r, tx.s, "sender");
  return tx;
}

export function hashSponsoredTransaction(rawTx: Hex): Hex {
  decodeSponsoredTransaction(rawTx);
  return keccak256(rawTx);
}

function pad32Hex(val: bigint): string {
  return val.toString(16).padStart(64, "0");
}

export async function recoverSponsoredSender(tx: SignedSponsoredTx): Promise<Address> {
  validateEcdsaSignature(tx.yParity, tx.r, tx.s, "sender");
  const digest = computeSenderDigest(tx);
  const sigHex: Hex = `0x${pad32Hex(tx.r)}${pad32Hex(tx.s)}${(tx.yParity + 27).toString(16).padStart(2, "0")}`;
  return getAddress(await recoverAddress({ hash: digest, signature: sigHex }));
}

export async function recoverEoaPayer(
  input: EoaPayerDigestInput,
  payerData: Hex
): Promise<Address> {
  if (!isHex(payerData) || size(payerData) !== 65) {
    throw new Error("EOA payerData must be exactly 65 bytes (r || s || yParity)");
  }
  const raw = payerData.slice(2).toLowerCase();
  const r = hexToBigInt(`0x${raw.slice(0, 64)}`);
  const s = hexToBigInt(`0x${raw.slice(64, 128)}`);
  const yParityByte = Number.parseInt(raw.slice(128, 130), 16);
  validateEcdsaSignature(yParityByte, r, s, "payer");

  const digest = computePayerDigest(input);
  const sigHex: Hex = `0x${raw.slice(0, 128)}${(yParityByte + 27).toString(16).padStart(2, "0")}`;
  return getAddress(await recoverAddress({ hash: digest, signature: sigHex }));
}

export interface LocalSecp256k1Signer {
  readonly address: Address;
  signDigest(digest: Hex): Promise<{ yParity: 0 | 1; r: bigint; s: bigint }>;
  toJSON(): { address: Address };
}

function normalizeLowS(yParity: number, rHex: Hex, sHex: Hex): { yParity: 0 | 1; r: bigint; s: bigint } {
  const r = hexToBigInt(rHex);
  let s = hexToBigInt(sHex);
  let normalizedParity = yParity & 1;

  if (s > SECP256K1_HALF_N) {
    s = SECP256K1_N - s;
    normalizedParity = normalizedParity === 0 ? 1 : 0;
  }

  validateEcdsaSignature(normalizedParity, r, s, "secp256k1");
  return {
    yParity: normalizedParity as 0 | 1,
    r,
    s
  };
}

/**
 * Wraps a local secp256k1 private key without exposing it as an enumerable property
 * or through JSON/inspect serialization.
 */
export function createLocalSecp256k1Signer(privateKey: Hex): LocalSecp256k1Signer {
  if (!isHex(privateKey) || size(privateKey) !== 32) {
    throw new Error("privateKey must be a 32-byte hex string");
  }
  const key = privateKey;
  const address = getAddress(privateKeyToAddress(key));

  const signer: LocalSecp256k1Signer = {
    address,
    async signDigest(digest: Hex) {
      if (!isHex(digest) || size(digest) !== 32) {
        throw new Error("digest must be a 32-byte hex string");
      }
      const sig = await sign({ hash: digest, privateKey: key });
      const parity =
        typeof sig.yParity === "number"
          ? sig.yParity
          : sig.v !== undefined
            ? Number(sig.v - 27n)
            : 0;
      return normalizeLowS(parity, sig.r, sig.s);
    },
    toJSON() {
      return { address };
    }
  };

  Object.defineProperty(signer, Symbol.for("nodejs.util.inspect.custom"), {
    value: () => `LocalSecp256k1Signer(${address})`,
    enumerable: false
  });

  return signer;
}

export interface ContractPayerDataOptions {
  raw?: Hex;
  claimedSender?: Address;
  grantId?: Hex;
}

/**
 * Encodes contract sponsor `payerData`. LighthouseSponsor treats `payerData`
 * as untrusted metadata and derives identity from authenticated `ctx.sender`.
 */
export function encodeContractPayerData(options?: ContractPayerDataOptions | Hex): Hex {
  if (!options) {
    return "0x";
  }
  if (typeof options === "string") {
    if (!isHex(options)) {
      throw new Error("payerData must be valid hex");
    }
    return options;
  }
  if (options.raw !== undefined) {
    if (!isHex(options.raw)) {
      throw new Error("payerData.raw must be valid hex");
    }
    return options.raw;
  }
  if (options.claimedSender !== undefined || options.grantId !== undefined) {
    const sender = options.claimedSender ? normalizeAddress(options.claimedSender, "claimedSender", true) : ZERO_ADDRESS;
    const grantId = (options.grantId ?? `0x${"00".repeat(32)}`) as Hex;
    if (!isHex(grantId) || size(grantId) !== 32) {
      throw new Error("grantId must be 32 bytes");
    }
    return encodeAbiParameters(
      [{ type: "address" }, { type: "bytes32" }],
      [sender, grantId]
    );
  }
  return "0x";
}

export async function signEoaPayerAuthorization(
  payerSigner: LocalSecp256k1Signer,
  input: EoaPayerDigestInput
): Promise<Hex> {
  const digest = computePayerDigest(input);
  const { yParity, r, s } = await payerSigner.signDigest(digest);
  const yParityHex = (yParity === 0 ? "0x00" : "0x01") as Hex;
  return concatHex([
    `0x${pad32Hex(r)}` as Hex,
    `0x${pad32Hex(s)}` as Hex,
    yParityHex
  ]);
}

export interface BuildSponsoredTxParams {
  chainId: bigint;
  nonce: bigint;
  maxPriorityFeePerGas: bigint;
  maxFeePerGas: bigint;
  gasLimit: bigint;
  to: Address | null;
  value?: bigint;
  data?: Hex;
  accessList?: AccessListEntry[];
  payer: Address;
  payerData?: Hex;
}

export function buildSponsoredTransactionRequest(params: BuildSponsoredTxParams): SponsoredTxRequest {
  const tx: SponsoredTxRequest = {
    chainId: params.chainId,
    nonce: params.nonce,
    maxPriorityFeePerGas: params.maxPriorityFeePerGas,
    maxFeePerGas: params.maxFeePerGas,
    gasLimit: params.gasLimit,
    to: params.to === null ? null : normalizeAddress(params.to, "to", false),
    value: params.value ?? 0n,
    data: params.data ?? "0x",
    accessList: params.accessList ?? [],
    payer: normalizeAddress(params.payer, "payer", false),
    payerData: params.payerData ?? "0x"
  };
  validateSponsoredTxFields(tx);
  return tx;
}

export interface SignedSponsoredTxBundle {
  tx: SignedSponsoredTx;
  rawTx: Hex;
  txHash: Hex;
  senderDigest: Hex;
  sender: Address;
}

export async function signSponsoredTransaction(
  request: SponsoredTxRequest,
  senderSigner: LocalSecp256k1Signer
): Promise<SignedSponsoredTxBundle> {
  validateSponsoredTxFields(request);
  const senderDigest = computeSenderDigest(request);
  const sig = await senderSigner.signDigest(senderDigest);
  const signedTx: SignedSponsoredTx = {
    ...request,
    yParity: sig.yParity,
    r: sig.r,
    s: sig.s
  };
  const rawTx = serializeSponsoredTransaction(signedTx);
  const txHash = hashSponsoredTransaction(rawTx);
  const recovered = await recoverSponsoredSender(signedTx);
  if (recovered.toLowerCase() !== senderSigner.address.toLowerCase()) {
    throw new Error("Recovered sender does not match local signer address");
  }
  return {
    tx: signedTx,
    rawTx,
    txHash,
    senderDigest,
    sender: recovered
  };
}

export interface DecodedSponsoredTxInspection {
  tx: SignedSponsoredTx;
  txHash: Hex;
  senderDigest: Hex;
  sender: Address;
  payerDataKind: "EMPTY" | "EOA_SIG_65B" | "CONTRACT_DATA";
  recoveredEoaPayer?: Address;
  maxWorstCaseFeeWei: bigint;
}

export async function inspectSignedSponsoredTransaction(
  rawTx: Hex
): Promise<DecodedSponsoredTxInspection> {
  const tx = decodeSponsoredTransaction(rawTx);
  const txHash = keccak256(rawTx);
  const senderDigest = computeSenderDigest(tx);
  const sender = await recoverSponsoredSender(tx);

  let payerDataKind: DecodedSponsoredTxInspection["payerDataKind"] = "CONTRACT_DATA";
  let recoveredEoaPayer: Address | undefined;

  if (size(tx.payerData) === 0) {
    payerDataKind = "EMPTY";
  } else if (size(tx.payerData) === 65) {
    try {
      recoveredEoaPayer = await recoverEoaPayer(
        {
          chainId: tx.chainId,
          sender,
          nonce: tx.nonce,
          maxPriorityFeePerGas: tx.maxPriorityFeePerGas,
          maxFeePerGas: tx.maxFeePerGas,
          gasLimit: tx.gasLimit
        },
        tx.payerData
      );
      payerDataKind = "EOA_SIG_65B";
    } catch {
      payerDataKind = "CONTRACT_DATA";
    }
  }

  return {
    tx,
    txHash,
    senderDigest,
    sender,
    payerDataKind,
    recoveredEoaPayer,
    maxWorstCaseFeeWei: tx.gasLimit * tx.maxFeePerGas
  };
}

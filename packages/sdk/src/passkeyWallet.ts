import {
  type Address,
  type Hex,
  bytesToHex,
  encodeAbiParameters,
  encodeFunctionData,
  encodePacked,
  getAddress,
  getContractAddress,
  hexToBytes,
  isAddress,
  isHex,
  keccak256,
  parseAbi,
  sha256,
  size,
  toHex
} from "viem";
import { ZERO_ADDRESS } from "./sponsoredTx.js";

export const P256_P =
  0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
export const P256_A =
  0xffffffff00000001000000000000000000000000fffffffffffffffffffffffcn;
export const P256_B =
  0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
export const P256_N =
  0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
export const P256_HALF_N = P256_N / 2n;

export enum OperationKind {
  NATIVE_TRANSFER = 0,
  ERC20_TRANSFER = 1,
  CONTRACT_CALL = 2
}

export interface OwnerOperation {
  kind: OperationKind;
  target: Address;
  recipient: Address;
  value: bigint;
  data: Hex;
  nonce: bigint;
  deadline: bigint;
  allowedRelayer: Address;
}

export interface WebAuthnAssertion {
  authenticatorData: Hex;
  clientDataJSON: string;
  r: Hex;
  s: Hex;
}

export interface WalletIdentityConfig {
  ownerPubKeyX: Hex;
  ownerPubKeyY: Hex;
  rpIdHash: Hex;
  allowedOrigin: string;
  userSalt: Hex;
}

export const WEBAUTHN_VERIFIER_ABI = parseAbi([
  "function verifyAssertion(bytes32 challenge, (bytes authenticatorData, string clientDataJSON, bytes32 r, bytes32 s) assertion, bytes32 qx, bytes32 qy, bytes32 expectedRpIdHash, string expectedOrigin) external view returns (bool)",
  "function isValidPublicKey(bytes32 qx, bytes32 qy) external pure returns (bool)"
]);

export const LIGHTHOUSE_WALLET_FACTORY_ABI = parseAbi([
  "function verifier() external view returns (address)",
  "function gasKeyRegistry() external view returns (address)",
  "function implementation() external view returns (address)",
  "function computeSalt(bytes32 ownerPubKeyX, bytes32 ownerPubKeyY, bytes32 rpIdHash, string allowedOrigin, bytes32 userSalt) external pure returns (bytes32)",
  "function predictWalletAddress(bytes32 ownerPubKeyX, bytes32 ownerPubKeyY, bytes32 rpIdHash, string allowedOrigin, bytes32 userSalt) external view returns (address)",
  "function createWallet(bytes32 ownerPubKeyX, bytes32 ownerPubKeyY, bytes32 rpIdHash, string allowedOrigin, bytes32 userSalt) external returns (address wallet)",
  "function isDeployed(address wallet) external view returns (bool)"
]);

export const LIGHTHOUSE_WALLET_ABI = parseAbi([
  "function verifier() external view returns (address)",
  "function factory() external view returns (address)",
  "function gasKeyRegistry() external view returns (address)",
  "function initialized() external view returns (bool)",
  "function nonce() external view returns (uint256)",
  "function ownerPublicKey() external view returns (bytes32 qx, bytes32 qy)",
  "function rpIdHash() external view returns (bytes32)",
  "function allowedOrigin() external view returns (string)",
  "function domainSeparator() external view returns (bytes32)",
  "function getOperationDigest((uint8 kind, address target, address recipient, uint256 value, bytes data, uint256 nonce, uint64 deadline, address allowedRelayer) op) external view returns (bytes32)",
  "function executeWithPasskey((uint8 kind, address target, address recipient, uint256 value, bytes data, uint256 nonce, uint64 deadline, address allowedRelayer) op, (bytes authenticatorData, string clientDataJSON, bytes32 r, bytes32 s) assertion) external returns (bytes result)",
  "function getCreateGasKeyDigest((address agent, address sponsor, uint8 allowedOpsMask, address allowedToken, address allowedOutputToken, address allowedAdapter, address allowedRecipient, uint256 maxAssetSpend, uint256 maxSpendPerTx, uint256 requestedGasBudget, uint64 requestedMaxGasPerTx, uint32 requestedTxQuota, uint64 validAfter, uint64 validUntil) params, uint256 opNonce, uint64 deadline, address allowedRelayer) external view returns (bytes32)",
  "function getUpdateGasKeyDigest((bytes32 grantId, uint32 expectedAuthVersion, uint8 allowedOpsMask, address allowedToken, address allowedOutputToken, address allowedAdapter, address allowedRecipient, uint256 maxAssetSpend, uint256 maxSpendPerTx, uint256 requestedGasBudget, uint64 requestedMaxGasPerTx, uint32 requestedTxQuota, uint64 validAfter, uint64 validUntil) params, uint256 opNonce, uint64 deadline, address allowedRelayer) external view returns (bytes32)",
  "function getRevokeGasKeyDigest(bytes32 grantId, uint32 expectedAuthVersion, uint256 opNonce, uint64 deadline, address allowedRelayer) external view returns (bytes32)",
  "function authorizeGasKey((address agent, address sponsor, uint8 allowedOpsMask, address allowedToken, address allowedOutputToken, address allowedAdapter, address allowedRecipient, uint256 maxAssetSpend, uint256 maxSpendPerTx, uint256 requestedGasBudget, uint64 requestedMaxGasPerTx, uint32 requestedTxQuota, uint64 validAfter, uint64 validUntil) params, uint256 opNonce, uint64 deadline, address allowedRelayer, (bytes authenticatorData, string clientDataJSON, bytes32 r, bytes32 s) assertion) external returns (bytes32 grantId)",
  "function updateGasKey((bytes32 grantId, uint32 expectedAuthVersion, uint8 allowedOpsMask, address allowedToken, address allowedOutputToken, address allowedAdapter, address allowedRecipient, uint256 maxAssetSpend, uint256 maxSpendPerTx, uint256 requestedGasBudget, uint64 requestedMaxGasPerTx, uint32 requestedTxQuota, uint64 validAfter, uint64 validUntil) params, uint256 opNonce, uint64 deadline, address allowedRelayer, (bytes authenticatorData, string clientDataJSON, bytes32 r, bytes32 s) assertion) external",
  "function revokeGasKey(bytes32 grantId, uint32 expectedAuthVersion, uint256 opNonce, uint64 deadline, address allowedRelayer, (bytes authenticatorData, string clientDataJSON, bytes32 r, bytes32 s) assertion) external",
  "function executeWithGasKey((bytes32 grantId, uint8 kind, address tokenIn, address tokenOut, address adapter, address recipient, uint256 amountIn, uint256 minAmountOut, uint64 deadline) op) external returns (uint256 amountOut)"
]);

const DOMAIN_TYPEHASH = keccak256(
  toHex("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)")
);
const DOMAIN_NAME_HASH = keccak256(toHex("LighthouseWallet"));
const DOMAIN_VERSION_HASH = keccak256(toHex("1"));
const OPERATION_TYPEHASH = keccak256(
  toHex(
    "OwnerOperation(uint8 kind,address target,address recipient,uint256 value,bytes32 dataHash,uint256 nonce,uint64 deadline,address allowedRelayer)"
  )
);

// Standard DER SubjectPublicKeyInfo prefix for id-ecPublicKey + prime256v1 (26 bytes)
const P256_SPKI_PREFIX_HEX = "3059301306072a8648ce3d020106082a8648ce3d030107034200";

function toBytes(input: Uint8Array | Hex, label: string): Uint8Array {
  if (input instanceof Uint8Array) {
    return input;
  }
  if (!isHex(input)) {
    throw new Error(`${label} must be Uint8Array or hex string`);
  }
  return hexToBytes(input);
}

function assertBytes32Hex(value: Hex, label: string): Hex {
  if (!isHex(value) || size(value) !== 32) {
    throw new Error(`${label} must be 32-byte hex`);
  }
  return value.toLowerCase() as Hex;
}

function assertValidAddress(addr: string, label: string): Address {
  if (!isAddress(addr, { strict: false })) {
    throw new Error(`${label} is not a valid address`);
  }
  return getAddress(addr);
}

export function isValidP256PublicKey(qxHex: Hex, qyHex: Hex): boolean {
  const x = BigInt(assertBytes32Hex(qxHex, "qx"));
  const y = BigInt(assertBytes32Hex(qyHex, "qy"));
  if (x >= P256_P || y >= P256_P) {
    return false;
  }
  if (x === 0n && y === 0n) {
    return false;
  }
  const lhs = (y * y) % P256_P;
  const rhs = (((x * x + P256_A) % P256_P) * x + P256_B) % P256_P;
  return lhs === rhs;
}

export function computeRpIdHash(rpId: string): Hex {
  if (!rpId || rpId.trim().length === 0) {
    throw new Error("rpId must be non-empty");
  }
  return sha256(toHex(rpId));
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function encodeBase64Url(input: Uint8Array | Hex): string {
  const bytes = toBytes(input, "base64url input");
  let base64 = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    base64 += BASE64_ALPHABET[(triplet >> 18) & 0x3f];
    base64 += BASE64_ALPHABET[(triplet >> 12) & 0x3f];
    base64 += has1 ? BASE64_ALPHABET[(triplet >> 6) & 0x3f] : "=";
    base64 += has2 ? BASE64_ALPHABET[triplet & 0x3f] : "=";
  }
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function computeWalletSalt(config: WalletIdentityConfig): Hex {
  const qx = assertBytes32Hex(config.ownerPubKeyX, "ownerPubKeyX");
  const qy = assertBytes32Hex(config.ownerPubKeyY, "ownerPubKeyY");
  const rpIdHash = assertBytes32Hex(config.rpIdHash, "rpIdHash");
  const userSalt = assertBytes32Hex(config.userSalt, "userSalt");
  if (!config.allowedOrigin || config.allowedOrigin.length > 256) {
    throw new Error("allowedOrigin must be 1..256 bytes");
  }
  return keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "bytes32" }
      ],
      [qx, qy, rpIdHash, keccak256(toHex(config.allowedOrigin)), userSalt]
    )
  );
}

export function buildEip1167InitCode(implementation: Address): Hex {
  const impl = assertValidAddress(implementation, "implementation").slice(2).toLowerCase();
  return `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${impl}5af43d82803e903d91602b57fd5bf3`;
}

export function predictLighthouseWalletAddress(
  factory: Address,
  implementation: Address,
  config: WalletIdentityConfig
): Address {
  const factoryAddr = assertValidAddress(factory, "factory");
  const salt = computeWalletSalt(config);
  const bytecode = buildEip1167InitCode(implementation);
  return getContractAddress({
    opcode: "CREATE2",
    from: factoryAddr,
    salt,
    bytecode
  });
}

export function computeWalletDomainSeparator(chainId: bigint, walletAddress: Address): Hex {
  if (chainId <= 0n) {
    throw new Error("chainId must be positive");
  }
  const wallet = assertValidAddress(walletAddress, "walletAddress");
  return keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" }
      ],
      [DOMAIN_TYPEHASH, DOMAIN_NAME_HASH, DOMAIN_VERSION_HASH, chainId, wallet]
    )
  );
}

export function validateOwnerOperation(op: OwnerOperation): void {
  const target = assertValidAddress(op.target, "target");
  const recipient = assertValidAddress(op.recipient, "recipient");
  assertValidAddress(op.allowedRelayer, "allowedRelayer");
  if (target === ZERO_ADDRESS) {
    throw new Error("operation target must not be zero address");
  }
  if (op.value < 0n) {
    throw new Error("operation value must be non-negative");
  }
  if (op.nonce < 0n) {
    throw new Error("operation nonce must be non-negative");
  }
  if (op.deadline <= 0n || op.deadline > 0xffffffffffffffffn) {
    throw new Error("operation deadline must fit uint64 > 0");
  }
  if (!isHex(op.data) || (op.data.length - 2) % 2 !== 0) {
    throw new Error("operation data must be valid even-length hex");
  }

  if (op.kind === OperationKind.NATIVE_TRANSFER) {
    if (recipient !== ZERO_ADDRESS || op.data !== "0x") {
      throw new Error("NATIVE_TRANSFER requires zero recipient and empty data");
    }
  } else if (op.kind === OperationKind.ERC20_TRANSFER) {
    if (recipient === ZERO_ADDRESS || op.data !== "0x") {
      throw new Error("ERC20_TRANSFER requires non-zero recipient and empty data");
    }
  } else if (op.kind === OperationKind.CONTRACT_CALL) {
    if (recipient !== ZERO_ADDRESS) {
      throw new Error("CONTRACT_CALL requires zero recipient");
    }
  } else {
    throw new Error(`Unsupported OperationKind: ${String(op.kind)}`);
  }
}

export function computeOwnerOperationDigest(
  chainId: bigint,
  walletAddress: Address,
  op: OwnerOperation
): Hex {
  validateOwnerOperation(op);
  const domainSeparator = computeWalletDomainSeparator(chainId, walletAddress);
  const structHash = keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint8" },
        { type: "address" },
        { type: "address" },
        { type: "uint256" },
        { type: "bytes32" },
        { type: "uint256" },
        { type: "uint64" },
        { type: "address" }
      ],
      [
        OPERATION_TYPEHASH,
        op.kind,
        assertValidAddress(op.target, "target"),
        assertValidAddress(op.recipient, "recipient"),
        op.value,
        keccak256(op.data),
        op.nonce,
        op.deadline,
        assertValidAddress(op.allowedRelayer, "allowedRelayer")
      ]
    )
  );
  return keccak256(encodePacked(["bytes2", "bytes32", "bytes32"], ["0x1901", domainSeparator, structHash]));
}

export function buildNativeTransferOperation(params: {
  to: Address;
  value: bigint;
  nonce: bigint;
  deadline: bigint;
  allowedRelayer?: Address;
}): OwnerOperation {
  const op: OwnerOperation = {
    kind: OperationKind.NATIVE_TRANSFER,
    target: assertValidAddress(params.to, "to"),
    recipient: ZERO_ADDRESS,
    value: params.value,
    data: "0x",
    nonce: params.nonce,
    deadline: params.deadline,
    allowedRelayer: params.allowedRelayer ?? ZERO_ADDRESS
  };
  validateOwnerOperation(op);
  return op;
}

export function buildErc20TransferOperation(params: {
  token: Address;
  recipient: Address;
  amount: bigint;
  nonce: bigint;
  deadline: bigint;
  allowedRelayer?: Address;
}): OwnerOperation {
  const op: OwnerOperation = {
    kind: OperationKind.ERC20_TRANSFER,
    target: assertValidAddress(params.token, "token"),
    recipient: assertValidAddress(params.recipient, "recipient"),
    value: params.amount,
    data: "0x",
    nonce: params.nonce,
    deadline: params.deadline,
    allowedRelayer: params.allowedRelayer ?? ZERO_ADDRESS
  };
  validateOwnerOperation(op);
  return op;
}

export function buildContractCallOperation(params: {
  target: Address;
  value?: bigint;
  data: Hex;
  nonce: bigint;
  deadline: bigint;
  allowedRelayer?: Address;
}): OwnerOperation {
  const op: OwnerOperation = {
    kind: OperationKind.CONTRACT_CALL,
    target: assertValidAddress(params.target, "target"),
    recipient: ZERO_ADDRESS,
    value: params.value ?? 0n,
    data: params.data,
    nonce: params.nonce,
    deadline: params.deadline,
    allowedRelayer: params.allowedRelayer ?? ZERO_ADDRESS
  };
  validateOwnerOperation(op);
  return op;
}

export function normalizeP256Signature(r: bigint, s: bigint): { r: Hex; s: Hex } {
  if (r <= 0n || r >= P256_N) {
    throw new Error("P-256 signature r out of curve order range");
  }
  if (s <= 0n || s >= P256_N) {
    throw new Error("P-256 signature s out of curve order range");
  }
  const lowS = s > P256_HALF_N ? P256_N - s : s;
  return {
    r: `0x${r.toString(16).padStart(64, "0")}`,
    s: `0x${lowS.toString(16).padStart(64, "0")}`
  };
}

function readDerInteger(bytes: Uint8Array, offset: number): { value: bigint; nextOffset: number } {
  if (offset + 2 > bytes.length || bytes[offset] !== 0x02) {
    throw new Error("Invalid DER INTEGER tag");
  }
  const len = bytes[offset + 1];
  const start = offset + 2;
  const end = start + len;
  if (len === 0 || end > bytes.length) {
    throw new Error("Invalid DER INTEGER length");
  }
  // Reject negative integers or non-minimal DER zero-padding
  if ((bytes[start] & 0x80) !== 0) {
    throw new Error("Negative DER INTEGER not allowed");
  }
  let slice = bytes.subarray(start, end);
  if (slice[0] === 0x00) {
    if (slice.length === 1 || (slice[1] & 0x80) === 0) {
      throw new Error("Non-canonical DER INTEGER leading zero");
    }
    slice = slice.subarray(1);
  }
  if (slice.length > 32) {
    throw new Error("DER INTEGER exceeds 32 bytes");
  }
  const value = BigInt(bytesToHex(slice));
  return { value, nextOffset: end };
}

export function parseDerP256Signature(der: Uint8Array | Hex): { r: Hex; s: Hex } {
  const bytes = toBytes(der, "DER signature");
  if (bytes.length < 8 || bytes[0] !== 0x30) {
    throw new Error("Invalid DER SEQUENCE header");
  }
  const seqLen = bytes[1];
  if (seqLen >= 0x80 || 2 + seqLen !== bytes.length) {
    throw new Error("Invalid DER SEQUENCE length");
  }
  const rPart = readDerInteger(bytes, 2);
  const sPart = readDerInteger(bytes, rPart.nextOffset);
  if (sPart.nextOffset !== bytes.length) {
    throw new Error("Trailing bytes in DER signature");
  }
  return normalizeP256Signature(rPart.value, sPart.value);
}

export function parseSpkiP256PublicKey(spki: Uint8Array | Hex): { qx: Hex; qy: Hex } {
  const bytes = toBytes(spki, "SPKI public key");
  if (bytes.length !== 91) {
    throw new Error(`Expected 91-byte P-256 SPKI DER, got ${bytes.length} bytes`);
  }
  const prefixHex = bytesToHex(bytes.subarray(0, 26)).slice(2).toLowerCase();
  if (prefixHex !== P256_SPKI_PREFIX_HEX || bytes[26] !== 0x04) {
    throw new Error("Invalid P-256 SPKI header or uncompressed point marker");
  }
  const qx = bytesToHex(bytes.subarray(27, 59));
  const qy = bytesToHex(bytes.subarray(59, 91));
  if (!isValidP256PublicKey(qx, qy)) {
    throw new Error("SPKI coordinates are not on the secp256r1 curve");
  }
  return { qx, qy };
}

export function encodeWebAuthnAssertion(params: {
  authenticatorData: Uint8Array | Hex;
  clientDataJSON: Uint8Array | string;
  signatureDer: Uint8Array | Hex;
}): WebAuthnAssertion {
  const authBytes = toBytes(params.authenticatorData, "authenticatorData");
  if (authBytes.length < 37) {
    throw new Error("authenticatorData must be at least 37 bytes");
  }
  const clientDataJSON =
    typeof params.clientDataJSON === "string"
      ? params.clientDataJSON
      : new TextDecoder("utf-8", { fatal: true }).decode(params.clientDataJSON);
  const { r, s } = parseDerP256Signature(params.signatureDer);
  return {
    authenticatorData: bytesToHex(authBytes),
    clientDataJSON,
    r,
    s
  };
}

export function encodeCreateWalletCalldata(config: WalletIdentityConfig): Hex {
  return encodeFunctionData({
    abi: LIGHTHOUSE_WALLET_FACTORY_ABI,
    functionName: "createWallet",
    args: [
      assertBytes32Hex(config.ownerPubKeyX, "ownerPubKeyX"),
      assertBytes32Hex(config.ownerPubKeyY, "ownerPubKeyY"),
      assertBytes32Hex(config.rpIdHash, "rpIdHash"),
      config.allowedOrigin,
      assertBytes32Hex(config.userSalt, "userSalt")
    ]
  });
}

export function encodeExecuteWithPasskeyCalldata(
  op: OwnerOperation,
  assertion: WebAuthnAssertion
): Hex {
  validateOwnerOperation(op);
  return encodeFunctionData({
    abi: LIGHTHOUSE_WALLET_ABI,
    functionName: "executeWithPasskey",
    args: [
      {
        kind: op.kind,
        target: assertValidAddress(op.target, "target"),
        recipient: assertValidAddress(op.recipient, "recipient"),
        value: op.value,
        data: op.data,
        nonce: op.nonce,
        deadline: op.deadline,
        allowedRelayer: assertValidAddress(op.allowedRelayer, "allowedRelayer")
      },
      {
        authenticatorData: assertion.authenticatorData,
        clientDataJSON: assertion.clientDataJSON,
        r: assertBytes32Hex(assertion.r, "assertion.r"),
        s: assertBytes32Hex(assertion.s, "assertion.s")
      }
    ]
  });
}

import { describe, expect, it } from "vitest";
import { getAddress, toRlp, type Hex } from "viem";
import {
  SECP256K1_HALF_N,
  ZERO_ADDRESS,
  computePayerDigest,
  computeSenderDigest,
  decodeSponsoredTransaction,
  hashSponsoredTransaction,
  recoverEoaPayer,
  recoverSponsoredSender,
  serializeSponsoredTransaction,
  type SignedSponsoredTx
} from "../src/sponsoredTx.js";

// Official test vector from PharosNetwork/pharos-proposal
// commit 64682a4369f17d061ebabb3bc8e3eddc4a39bb46 (proposals/sponsored_transaction.md)
const OFFICIAL_VECTOR = {
  chainId: 1337n,
  nonce: 0n,
  maxPriorityFeePerGas: 1n,
  maxFeePerGas: 10n,
  gasLimit: 50000n,
  to: null,
  value: 0n,
  data: "0x6000" as Hex,
  accessList: [],
  sender: getAddress("0x19e7e376e7c213b7e7e7e46cc70a5dd086daff2a"),
  payer: getAddress("0x1563915e194d8cfba1943570603f7606a3115508"),
  payerDigest: "0xa869aff4d1e5e7842591555af8f4d4ae957f4f16ce67846dae43ce4917401143" as Hex,
  payerData:
    "0x8db884349cab407ff72e20e2210dce9c197fb20972669e5229c63b6797a9786813be0756a50d40116344bea784813e3edc06c12297b69c28bb517609c3da324f00" as Hex,
  senderDigest: "0xbcdd6a47eb61aebd0bf0c10495715e0b79117e7574f9c29232a13c1dd469e761" as Hex,
  signedTransaction:
    "0x53f8aa82053980010a82c3508080826000c0941563915e194d8cfba1943570603f7606a3115508b8418db884349cab407ff72e20e2210dce9c197fb20972669e5229c63b6797a9786813be0756a50d40116344bea784813e3edc06c12297b69c28bb517609c3da324f0001a095792930f25103b264d0214d94b1474761e60ac682fcf4fb872025f7fc0464d0a04ada0eb20f64b5be56c19f9c34fcf026079129a9393da5d5171ab398a1d441eb" as Hex,
  transactionHash:
    "0xc66e09ea428485b2dbf61a7c74b39acaf302aa8670b3dd7d4f212c06709607fe" as Hex
};

describe("Pharos native 0x53 sponsored transaction codec", () => {
  it("matches official payer_digest, sender_digest, signed_transaction, and transaction_hash", async () => {
    const payerDigest = computePayerDigest({
      chainId: OFFICIAL_VECTOR.chainId,
      sender: OFFICIAL_VECTOR.sender,
      nonce: OFFICIAL_VECTOR.nonce,
      maxPriorityFeePerGas: OFFICIAL_VECTOR.maxPriorityFeePerGas,
      maxFeePerGas: OFFICIAL_VECTOR.maxFeePerGas,
      gasLimit: OFFICIAL_VECTOR.gasLimit
    });
    expect(payerDigest).toBe(OFFICIAL_VECTOR.payerDigest);

    const recoveredPayer = await recoverEoaPayer(
      {
        chainId: OFFICIAL_VECTOR.chainId,
        sender: OFFICIAL_VECTOR.sender,
        nonce: OFFICIAL_VECTOR.nonce,
        maxPriorityFeePerGas: OFFICIAL_VECTOR.maxPriorityFeePerGas,
        maxFeePerGas: OFFICIAL_VECTOR.maxFeePerGas,
        gasLimit: OFFICIAL_VECTOR.gasLimit
      },
      OFFICIAL_VECTOR.payerData
    );
    expect(recoveredPayer).toBe(OFFICIAL_VECTOR.payer);

    const senderDigest = computeSenderDigest({
      chainId: OFFICIAL_VECTOR.chainId,
      nonce: OFFICIAL_VECTOR.nonce,
      maxPriorityFeePerGas: OFFICIAL_VECTOR.maxPriorityFeePerGas,
      maxFeePerGas: OFFICIAL_VECTOR.maxFeePerGas,
      gasLimit: OFFICIAL_VECTOR.gasLimit,
      to: OFFICIAL_VECTOR.to,
      value: OFFICIAL_VECTOR.value,
      data: OFFICIAL_VECTOR.data,
      accessList: OFFICIAL_VECTOR.accessList,
      payer: OFFICIAL_VECTOR.payer,
      payerData: OFFICIAL_VECTOR.payerData
    });
    expect(senderDigest).toBe(OFFICIAL_VECTOR.senderDigest);
    expect(senderDigest).not.toBe(payerDigest);

    const decoded = decodeSponsoredTransaction(OFFICIAL_VECTOR.signedTransaction);
    expect(decoded.chainId).toBe(1337n);
    expect(decoded.nonce).toBe(0n);
    expect(decoded.gasLimit).toBe(50000n);
    expect(decoded.to).toBeNull();
    expect(decoded.payer).toBe(OFFICIAL_VECTOR.payer);
    expect(decoded.payerData).toBe(OFFICIAL_VECTOR.payerData);
    expect(decoded.yParity).toBe(1);

    const recoveredSender = await recoverSponsoredSender(decoded);
    expect(recoveredSender).toBe(OFFICIAL_VECTOR.sender);

    const reencoded = serializeSponsoredTransaction(decoded);
    expect(reencoded).toBe(OFFICIAL_VECTOR.signedTransaction);
    expect(hashSponsoredTransaction(reencoded)).toBe(OFFICIAL_VECTOR.transactionHash);
  });

  it("rejects zero payer, wrong type byte, invalid fee relation, uint64 overflow, and high-s", () => {
    const decoded = decodeSponsoredTransaction(OFFICIAL_VECTOR.signedTransaction);

    expect(() =>
      serializeSponsoredTransaction({ ...decoded, payer: ZERO_ADDRESS })
    ).toThrow(/zero address/i);

    expect(() =>
      decodeSponsoredTransaction(`0x02${OFFICIAL_VECTOR.signedTransaction.slice(4)}` as Hex)
    ).toThrow(/type byte/i);

    expect(() =>
      serializeSponsoredTransaction({
        ...decoded,
        maxPriorityFeePerGas: 20n,
        maxFeePerGas: 10n
      })
    ).toThrow(/maxFeePerGas/i);

    expect(() =>
      serializeSponsoredTransaction({
        ...decoded,
        gasLimit: 1n << 64n
      })
    ).toThrow(/out of range/i);

    const highS: SignedSponsoredTx = {
      ...decoded,
      s: SECP256K1_HALF_N + 1n
    };
    expect(() => serializeSponsoredTransaction(highS)).toThrow(/low-s/i);
  });

  it("rejects RLP payloads with 13 or 15 fields", () => {
    const short13 = `0x53${toRlp(Array(13).fill("0x") as Hex[]).slice(2)}` as Hex;
    const long15 = `0x53${toRlp(Array(15).fill("0x") as Hex[]).slice(2)}` as Hex;

    expect(() => decodeSponsoredTransaction(short13)).toThrow(/14 fields/i);
    expect(() => decodeSponsoredTransaction(long15)).toThrow(/14 fields/i);
  });
});

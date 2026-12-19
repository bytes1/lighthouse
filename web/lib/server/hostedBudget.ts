import { get, put } from "@vercel/blob";
import { getAddress, type Address, type Hex } from "viem";
import { checkFeeLimits } from "./relayBudget";

type Reservation = { at: number; wallet: Address; wei: string };
type Ledger = { nonce: string; hash: Hex; entries: Reservation[] };

// Commit the exact signed fee and nonce together before sending. A timeout or
// dropped transaction leaves the nonce reserved until the operator reconciles it.
export async function reserveHostedFee(sender: Address, wallet: Address, nonce: bigint,
  fee: bigint, hash: Hex, now = Date.now()): Promise<string | undefined> {
  const path = "lighthouse/688689/" + getAddress(sender) + ".json";
  try {
    const current = await get(path, { access: "private", useCache: false });
    if (current && (current.statusCode !== 200 || !current.blob.etag)) throw Error("Missing version");
    const ledger: Ledger = current
      ? await new Response(current.stream).json()
      : { nonce: "-1", hash, entries: [] };
    if (nonce <= BigInt(ledger.nonce)) return "The relay has a pending submission. Check activity before retrying.";
    const midnight = now - now % 86_400_000;
    const owner = getAddress(wallet);
    let total = 0n, personal = 0n, recent = 0, sharedRecent = 0;
    const entries = ledger.entries.filter(({ at, wallet: address, wei }) => {
      if (!Number.isSafeInteger(at) || BigInt(wei) <= 0n) throw Error("Invalid reservation");
      const same = getAddress(address) === owner;
      if (at >= midnight) {
        total += BigInt(wei);
        if (same) personal += BigInt(wei);
      }
      if (at > now - 60_000) {
        sharedRecent++;
        if (same) recent++;
      }
      return at >= midnight || at > now - 60_000;
    });
    const error = checkFeeLimits(recent, personal, total, fee);
    if (error) return error;
    if (sharedRecent >= 6) return "The relay has reached six submissions per minute. Try again shortly.";
    entries.push({ at: now, wallet: owner, wei: fee.toString() });
    // Only the winner of the conditional create/update may broadcast.
    await put(path, JSON.stringify({ nonce: nonce.toString(), hash, entries }), {
      access: "private", addRandomSuffix: false, contentType: "application/json",
      ...(current ? { ifMatch: current.blob.etag, allowOverwrite: true } : { allowOverwrite: false })
    });
  } catch {
    return "Could not reserve the shared relay budget. No transaction sent.";
  }
}

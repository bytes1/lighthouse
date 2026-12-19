import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { getAddress, parseEther, type Address } from "viem";

export function checkFeeLimits(recent: number, personal: bigint, total: bigint, fee: bigint) {
  if (fee <= 0n) throw Error("Invalid fee");
  if (recent >= 3) return "This wallet has reached three submissions per minute. Try again shortly.";
  if (personal + fee > parseEther("0.03")) return "Wallet daily gas limit reached. Try after midnight UTC.";
  if (total + fee > parseEther("0.10")) return "Shared daily gas limit reached. Try after midnight UTC.";
}

// Reserve the full signed fee even if the RPC times out. Never refund an uncertain send.
export function reserveRelayFee(wallet: Address, fee: bigint, now = Date.now(),
  directory = join(process.cwd(), ".relay-data")): string | undefined {
  const day = new Date(now).toISOString().slice(0, 10);
  const journal = join(directory, day + ".log");
  const lock = join(directory, "signer.lock");
  try {
    mkdirSync(directory, { recursive: true });
    const fd = openSync(lock, "wx");
    try {
      const owner = getAddress(wallet);
      let total = 0n, personal = 0n, recent = 0;
      // Include the previous minute across UTC midnight.
      const previous = new Date(now - 60_000).toISOString().slice(0, 10);
      for (const date of new Set([previous, day])) {
        const log = readFileSync(join(directory, date + ".log"), { encoding: "utf8", flag: "a+" });
        if (log && !log.endsWith("\n")) throw Error("Incomplete fee log");
        for (const line of log.trimEnd().split("\n")) {
          if (!line) continue;
          const [time, address, amount] = line.split(" ");
          const cost = BigInt(amount);
          if (cost <= 0n || !Number.isSafeInteger(Number(time))) throw Error("Invalid fee log");
          const sameWallet = getAddress(address) === owner;
          if (sameWallet && Number(time) > now - 60_000) recent++;
          if (date === day) {
            total += cost;
            if (sameWallet) personal += cost;
          }
        }
      }
      const error = checkFeeLimits(recent, personal, total, fee);
      if (error) return error;
      appendFileSync(journal, now + " " + owner + " " + fee + "\n", { flush: true });
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  } catch {
    return "Cannot reserve the relay gas budget. No transaction sent.";
  }
}

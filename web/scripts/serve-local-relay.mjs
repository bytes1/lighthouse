import { createServer } from "node:http";
import { once } from "node:events";
import next from "next";

// localhost can resolve to either loopback family. Use one Next handler and
// one signer lock without exposing the test relay on a LAN interface.
if (!process.env.RELAYER_LOCAL_WALLET || process.env.RELAYER_ENABLED !== "true") {
  throw new Error("Start the restricted server through pnpm relay:local.");
}

const app = next({ dev: process.env.NODE_ENV === "development", hostname: "localhost", port: 3000 });
await app.prepare();
const handler = app.getRequestHandler();
const listeners = [];
try {
  for (const host of ["127.0.0.1", "::1"]) {
    const server = createServer(handler);
    server.listen({ host, port: 3000, exclusive: true });
    try {
      await once(server, "listening");
      listeners.push(server);
    } catch (error) {
      if (host === "::1" && ["EAFNOSUPPORT", "EADDRNOTAVAIL"].includes(error.code)) continue;
      throw error;
    }
  }
} catch (error) {
  for (const server of listeners) server.close();
  await app.close();
  throw error;
}
console.log("Restricted Lighthouse relay ready at http://localhost:3000");

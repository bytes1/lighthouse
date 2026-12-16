export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.platform !== "win32") return;

    // Windows may trust an RPC certificate chain missing from Node's bundled roots.
    const tls = await import("node:tls");
    if (typeof tls.setDefaultCACertificates === "function") {
      tls.setDefaultCACertificates([...new Set([
        ...tls.getCACertificates("default"),
        ...tls.getCACertificates("system")
      ])]);
    }
  }
}

import type { NextConfig } from "next";
import path from "node:path";

const evidence = [
  "../evidence/part01-network-probe.json",
  "../evidence/part04-local-boundary-report.json",
  "../evidence/part06/{5a-identity-isolation,5b-fee-reconciliation,5c-concurrency,account-b-control,manifest,prerequisites}.json",
  "../evidence/part06/dry-run/dry-run-report.json",
  "../evidence/receipts/*.json"
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.resolve(process.cwd(), ".."),
  outputFileTracingExcludes: {
    "/*": ["../evidence/private/**/*", "../.env*", ".env*", ".relay-data/**/*"]
  },
  outputFileTracingIncludes: {
    "/api/evidence": evidence,
    "/security-lab": evidence,
    "/sponsorship": evidence
  },
  transpilePackages: ["@lighthouse/sdk"],
  webpack: (config) => {
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js", ".jsx"]
    };
    return config;
  }
};

export default nextConfig;

import {
  LighthouseClient,
  PHAROS_ATLANTIC,
  AgentActionKind,
  createHttpJsonRpcTransport,
  getRpcChainId,
  inspectSignedSponsoredTransaction,
  readLighthousePolicyAndPool,
  readSponsorVaultStatus,
  redactForReport,
  serializeEvidenceReport
} from "../packages/sdk/dist/index.js";

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        args[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (!next || next.startsWith("--")) {
          args[key] = true;
        } else {
          args[key] = next;
          i++;
        }
      }
    } else if (token === "-h") {
      args.help = true;
    } else {
      args._.push(token);
    }
  }
  return args;
}

function getRpcUrl(args) {
  return args.rpc || process.env.PHAROS_RPC_URL || PHAROS_ATLANTIC.rpcUrl;
}

function printUsage() {
  console.log(`Lighthouse GasKey CLI (Read-Only Diagnostics)

Usage:
  node scripts/gaskey-cli.mjs <command> [options]

Commands:
  decode        --raw <0x53...> [--json]
  pool-monitor  [--rpc <url>] [--registry <addr>] [--sponsors <addr1,addr2>] [--sponsor <addr> --sponsor-mode LIGHTHOUSE|OFFICIAL_CHALLENGE] [--pool-id <bytes32>] [--json]
  inspect       --wallet <addr> [--agent <addr> | --grant-id <bytes32>] [--gaskey-registry <addr>] [--sponsor <addr>] [--sponsor-mode LIGHTHOUSE|OFFICIAL_CHALLENGE] [--tokens <addr1,addr2>] [--rpc <url>] [--json]
  preflight     --wallet <addr> --agent <addr> --sponsor <addr> --token-in <addr> --recipient <addr> --amount <uint> [--action erc20|swap] [--adapter <addr>] [--token-out <addr>] [--min-out <uint>] [--deadline <sec>] [--gas-limit <uint>] [--max-fee <wei>] [--max-priority-fee <wei>] [--nonce <uint>] [--payer-data <hex>] [--sponsor-mode LIGHTHOUSE|OFFICIAL_CHALLENGE] [--gaskey-registry <addr>] [--rpc <url>] [--json]
  diagnose      --tx-hash <bytes32> [--raw <0x53...>] [--sponsor <addr>] [--registry <addr>] [--grant-id <bytes32>] [--sender-before <wei>] [--sponsor-locked-before <wei>] [--rpc <url>] [--json]

Notes:
  - All CLI commands run strictly in READ_ONLY mode and never broadcast transactions or log private keys.
  - Pre-build SDK before direct execution if needed: pnpm build:sdk`);
}

function printHumanHeader(title, jsonFlag) {
  if (!jsonFlag) {
    console.log(`=== ${title} ===`);
  }
}

async function cmdDecode(args) {
  if (!args.raw || typeof args.raw !== "string") {
    throw new Error("--raw <0x53...> is required");
  }
  const inspected = await inspectSignedSponsoredTransaction(args.raw);
  const report = {
    mode: "READ_ONLY_LOCAL_DECODE",
    provenance: "LOCAL_CRYPTOGRAPHIC_VERIFICATION",
    txHash: inspected.txHash,
    senderDigest: inspected.senderDigest,
    recoveredSender: inspected.sender,
    payerDataKind: inspected.payerDataKind,
    recoveredEoaPayer: inspected.recoveredEoaPayer ?? null,
    worstCaseFeeReservationWei: inspected.maxWorstCaseFeeWei,
    tx: inspected.tx
  };

  if (args.json) {
    console.log(serializeEvidenceReport(report));
    return;
  }

  printHumanHeader("Decoded Pharos 0x53 Sponsored Transaction [LOCAL VERIFIED]", false);
  console.log(`Tx Hash:                ${report.txHash}`);
  console.log(`Chain ID:               ${inspected.tx.chainId.toString()}`);
  console.log(`Sender (ecrecover):     ${inspected.sender}`);
  console.log(`Nonce:                  ${inspected.tx.nonce.toString()}`);
  console.log(`To:                     ${inspected.tx.to ?? "CONTRACT_CREATION"}`);
  console.log(`Payer:                  ${inspected.tx.payer}`);
  console.log(`PayerData Kind:         ${inspected.payerDataKind}`);
  if (inspected.recoveredEoaPayer) {
    console.log(`Recovered EOA Payer:    ${inspected.recoveredEoaPayer}`);
  }
  console.log(`Gas Limit:              ${inspected.tx.gasLimit.toString()}`);
  console.log(`Max Fee Per Gas:        ${inspected.tx.maxFeePerGas.toString()} wei`);
  console.log(`Max Priority Fee:       ${inspected.tx.maxPriorityFeePerGas.toString()} wei`);
  console.log(`Worst-Case Reserve:     ${inspected.maxWorstCaseFeeWei.toString()} wei`);
}

async function cmdPoolMonitor(args) {
  const rpcUrl = getRpcUrl(args);
  const transport = createHttpJsonRpcTransport(rpcUrl);
  const registryAddress = args.registry || PHAROS_ATLANTIC.sponsorRegistry;

  const [chainId, blockNumberHex] = await Promise.all([
    getRpcChainId(transport),
    transport.request("eth_blockNumber")
  ]);
  const blockNumber = BigInt(blockNumberHex);

  const targets = [];
  if (args.sponsors && typeof args.sponsors === "string") {
    for (const s of args.sponsors.split(",").map((x) => x.trim()).filter(Boolean)) {
      targets.push({
        label: "CustomTarget",
        address: s,
        mode: args["sponsor-mode"] || "OFFICIAL_CHALLENGE"
      });
    }
  } else {
    targets.push({
      label: "OfficialFaucetSponsor",
      address: PHAROS_ATLANTIC.faucetSponsor,
      mode: "OFFICIAL_CHALLENGE"
    });
    targets.push({
      label: "OfficialTargetedSponsor",
      address: PHAROS_ATLANTIC.targetedSponsor,
      mode: "OFFICIAL_CHALLENGE"
    });
    if (args.sponsor || process.env.LIGHTHOUSE_SPONSOR_ADDRESS) {
      targets.push({
        label: "LighthouseSponsor",
        address: args.sponsor || process.env.LIGHTHOUSE_SPONSOR_ADDRESS,
        mode: args["sponsor-mode"] || "LIGHTHOUSE"
      });
    }
  }

  const sponsors = await Promise.all(
    targets.map(async (target) => {
      const vault = await readSponsorVaultStatus(transport, {
        sponsorAddress: target.address,
        registryAddress,
        mode: target.mode
      });
      return {
        label: target.label,
        ...vault
      };
    })
  );

  const report = {
    mode: "READ_ONLY_ON_DEMAND_MONITOR",
    provenance: "ON_CHAIN_CONFIRMED_RPC_STATE",
    rpcUrl,
    chainId,
    blockNumber,
    registryAddress,
    sponsors
  };

  if (args.json) {
    console.log(serializeEvidenceReport(report));
    return;
  }

  printHumanHeader("Pharos Atlantic Sponsor Pool Monitor [ON-CHAIN READ-ONLY]", false);
  console.log(`RPC:           ${rpcUrl}`);
  console.log(`Chain ID:      ${chainId.toString()} | Block: ${blockNumber.toString()}`);
  console.log(`Registry:      ${registryAddress}`);
  for (const s of sponsors) {
    console.log(`\n- ${s.label} (${s.address}) [${s.mode}]`);
    console.log(`  Deployed:         ${s.deployed}`);
    if (s.deployed) {
      console.log(`  Registry Paused:  ${s.registryPaused}`);
      console.log(`  Locked Balance:   ${s.lockedBalanceWei?.toString() ?? "unknown"} wei`);
      console.log(`  Pending Withdraw: ${s.pendingWithdrawalWei?.toString() ?? "0"} wei`);
      if (s.mode === "LIGHTHOUSE") {
        console.log(`  Policy Paused:    ${s.paused}`);
        console.log(`  Committed Budget: ${s.totalCommittedBudgetWei?.toString() ?? "0"} wei`);
        console.log(`  Reserved Gas:     ${s.totalReservedGasWei?.toString() ?? "0"} wei`);
        console.log(`  Uncommitted Vault:${s.uncommittedVaultBalanceWei?.toString() ?? "0"} wei`);
      }
    }
  }
}

async function cmdInspect(args) {
  if (!args.wallet) {
    throw new Error("--wallet <address> is required");
  }
  const rpcUrl = getRpcUrl(args);
  const sponsorMode = args["sponsor-mode"] || "LIGHTHOUSE";
  const sponsorAddress = args.sponsor || process.env.LIGHTHOUSE_SPONSOR_ADDRESS;
  const gasKeyRegistryAddress = args["gaskey-registry"] || process.env.LIGHTHOUSE_GASKEY_REGISTRY_ADDRESS;
  const tokens = typeof args.tokens === "string"
    ? args.tokens.split(",").map((t) => t.trim()).filter(Boolean)
    : [];

  const client = new LighthouseClient({
    rpcUrl,
    sponsorMode,
    sponsorAddress,
    sponsorRegistryAddress: args.registry || PHAROS_ATLANTIC.sponsorRegistry,
    gasKeyRegistryAddress
  });

  const walletBalances = await client.getWalletBalances(args.wallet, tokens);
  let grant = null;
  if (args["grant-id"] && gasKeyRegistryAddress) {
    grant = {
      grantId: args["grant-id"],
      grant: await client.getGasKeyGrantById(args["grant-id"])
    };
  } else if (args.agent && gasKeyRegistryAddress) {
    grant = await client.getActiveGasKey(args.wallet, args.agent);
  }

  let sponsorPolicy = null;
  if (sponsorAddress && grant?.grantId) {
    sponsorPolicy = await client.getSponsorPolicyAndQuota(grant.grantId, sponsorAddress);
  } else if (sponsorAddress) {
    sponsorPolicy = {
      mode: sponsorMode,
      vault: await client.getSponsorVaultStatus({
        sponsorAddress,
        sponsorMode,
        agentAddress: args.agent,
        targetAddress: args.wallet
      })
    };
  }

  const report = {
    mode: "READ_ONLY_INSPECT",
    provenance: "ON_CHAIN_CONFIRMED_RPC_STATE",
    rpcUrl,
    walletBalances,
    grant,
    sponsorPolicy
  };

  if (args.json) {
    console.log(serializeEvidenceReport(report));
    return;
  }

  printHumanHeader("GasKey Wallet & Policy Inspection [ON-CHAIN READ-ONLY]", false);
  console.log(`Wallet:         ${walletBalances.walletAddress}`);
  console.log(`Native Balance: ${walletBalances.nativeBalanceWei.toString()} wei`);
  if (grant) {
    console.log(`Active Grant:   ${grant.grantId}`);
    console.log(`  Agent:        ${grant.grant.agent}`);
    console.log(`  Sponsor:      ${grant.grant.sponsor} (${grant.grant.sponsorStatusLabel})`);
    console.log(`  AuthVersion:  ${grant.grant.authVersion} | Revoked: ${grant.grant.revoked}`);
    console.log(`  Asset Left:   ${grant.grant.remainingAssetSpend.toString()} / ${grant.grant.maxAssetSpend.toString()}`);
  } else {
    console.log(`Grant:          Not queried or not found`);
  }
  if (sponsorPolicy?.policy) {
    const p = sponsorPolicy.policy;
    console.log(`Sponsor Policy: active=${p.active}, txUsed=${p.txUsed}/${p.txQuota}, gasRemaining=${p.remainingGasBudgetWei.toString()} wei`);
  }
}

async function cmdPreflight(args) {
  const required = ["wallet", "agent", "sponsor", "token-in", "recipient", "amount"];
  for (const r of required) {
    if (!args[r]) {
      throw new Error(`--${r} is required for preflight`);
    }
  }

  const rpcUrl = getRpcUrl(args);
  const sponsorMode = args["sponsor-mode"] || "LIGHTHOUSE";
  const client = new LighthouseClient({
    rpcUrl,
    sponsorMode,
    sponsorAddress: args.sponsor,
    sponsorRegistryAddress: args.registry || PHAROS_ATLANTIC.sponsorRegistry,
    gasKeyRegistryAddress: args["gaskey-registry"] || process.env.LIGHTHOUSE_GASKEY_REGISTRY_ADDRESS
  });

  let grantId = args["grant-id"];
  if (!grantId) {
    if (!client.gasKeyRegistryAddress) {
      throw new Error("Pass --grant-id or --gaskey-registry to resolve the active GasKey grant");
    }
    const active = await client.getActiveGasKey(args.wallet, args.agent);
    if (!active) {
      throw new Error(`No active GasKey grant found for wallet ${args.wallet} and agent ${args.agent}`);
    }
    grantId = active.grantId;
  }

  const deadline = BigInt(args.deadline ?? Math.floor(Date.now() / 1000) + 600);
  const action = args.action === "swap" ? "swap" : "erc20";
  const operation =
    action === "swap"
      ? client.buildAgentApprovedSwap({
          grantId,
          walletAddress: args.wallet,
          adapter: args.adapter || args["token-in"],
          tokenIn: args["token-in"],
          tokenOut: args["token-out"] || args["token-in"],
          amountIn: BigInt(args.amount),
          minAmountOut: BigInt(args["min-out"] ?? "1"),
          deadline
        })
      : client.buildAgentErc20Transfer({
          grantId,
          tokenIn: args["token-in"],
          recipient: args.recipient,
          amountIn: BigInt(args.amount),
          deadline
        });

  if (operation.kind === AgentActionKind.APPROVED_SWAP && !args.adapter) {
    throw new Error("--adapter is required when --action swap");
  }

  const result = await client.preflightAgentOperation({
    walletAddress: args.wallet,
    agentAddress: args.agent,
    operation,
    nonce: args.nonce !== undefined ? BigInt(args.nonce) : undefined,
    gasLimit: BigInt(args["gas-limit"] ?? "350000"),
    maxFeePerGas: BigInt(args["max-fee"] ?? "1000000000"),
    maxPriorityFeePerGas: BigInt(args["max-priority-fee"] ?? "1000000000"),
    payer: args.sponsor,
    payerData: args["payer-data"] || "0x"
  });

  const payload = {
    mode: "READ_ONLY_PREFLIGHT",
    provenance: "ADVISORY_SIMULATION_AND_RPC_READS",
    eligibleForSponsoredSubmission: result.report.eligibleForSponsoredSubmission,
    nonceUsed: result.nonceUsed,
    preflight: result.report,
    unsignedRequest: result.unsignedRequest
  };

  if (args.json) {
    console.log(serializeEvidenceReport(payload));
    return;
  }

  printHumanHeader("GasKey Sponsored Tx Preflight [ADVISORY / READ-ONLY]", false);
  console.log(`Eligible:   ${result.report.eligibleForSponsoredSubmission}`);
  console.log(`Worst-Case: ${result.report.worstCaseReservationWei.toString()} wei`);
  for (const c of result.report.checks) {
    console.log(`  [${c.status}] ${c.name}: ${c.detail}`);
  }
}

async function cmdDiagnose(args) {
  if (!args["tx-hash"]) {
    throw new Error("--tx-hash <bytes32> is required");
  }
  const rpcUrl = getRpcUrl(args);
  const client = new LighthouseClient({
    rpcUrl,
    sponsorAddress: args.sponsor || process.env.LIGHTHOUSE_SPONSOR_ADDRESS,
    sponsorRegistryAddress: args.registry || PHAROS_ATLANTIC.sponsorRegistry
  });

  const inspected = await client.inspectTransaction(args["tx-hash"], {
    sponsorAddress: args.sponsor,
    grantId: args["grant-id"],
    senderBalanceBeforeWei:
      args["sender-before"] !== undefined ? BigInt(args["sender-before"]) : undefined,
    sponsorLockedBeforeWei:
      args["sponsor-locked-before"] !== undefined
        ? BigInt(args["sponsor-locked-before"])
        : undefined,
    rawTx: args.raw
  });

  const report = {
    mode: "READ_ONLY_DIAGNOSE",
    provenance: inspected.receipt ? "ON_CHAIN_RECEIPT_RECONCILIATION" : "UNCONFIRMED_OR_MISSING",
    ...inspected
  };

  if (args.json) {
    console.log(serializeEvidenceReport(report));
    return;
  }

  printHumanHeader("Transaction Fee Attribution & Diagnostics [READ-ONLY]", false);
  console.log(`Tx Hash:          ${args["tx-hash"]}`);
  console.log(`Category:         ${inspected.attribution.category}`);
  console.log(`Actual Payer:     ${inspected.attribution.actualPayer}`);
  console.log(`Requested Payer:  ${inspected.attribution.requestedPayer ?? "none"}`);
  console.log(`Receipt Status:   ${inspected.attribution.receiptStatus ?? "missing"}`);
  if (inspected.attribution.actualTransactionFeeWei !== undefined) {
    console.log(`Actual Tx Fee:    ${inspected.attribution.actualTransactionFeeWei.toString()} wei`);
  }
  if (inspected.attribution.evidenceGaps.length > 0) {
    console.log(`Evidence Gaps:`);
    for (const gap of inspected.attribution.evidenceGaps) {
      console.log(`  - ${gap}`);
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];

  if (!command || args.help) {
    printUsage();
    process.exit(0);
  }

  switch (command) {
    case "decode":
      await cmdDecode(args);
      break;
    case "pool-monitor":
      await cmdPoolMonitor(args);
      break;
    case "inspect":
      await cmdInspect(args);
      break;
    case "preflight":
      await cmdPreflight(args);
      break;
    case "diagnose":
      await cmdDiagnose(args);
      break;
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(JSON.stringify(redactForReport({ error: message }), null, 2));
  process.exit(1);
});

"use client";

import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import {
  clearActivityRecords,
  loadActivityRecords,
  upsertActivityRecord,
  type WalletActivityRecord
} from "@/lib/lighthouse/activityStore";
import {
  clearPasskeyWalletMetadata,
  exportWalletMetadataJson,
  getWalletSessionRemainingSeconds,
  importWalletMetadataJson,
  isWalletSessionUnlocked,
  loadPasskeyWalletMetadata,
  lockWalletSession,
  markWalletSessionUnlocked,
  type PasskeyWalletMetadata,
  savePasskeyWalletMetadata
} from "@/lib/lighthouse/walletStore";

export interface OnChainWalletStateResponse {
  checkedAt: string;
  rpcReachable: boolean;
  chainId: number | null;
  blockNumber: string | null;
  factory: {
    configured: boolean;
    address: Address | null;
    implementationAddress: Address | null;
  };
  wallet: {
    address: Address | null;
    predictedMatchesFactory: boolean | null;
    deployed: boolean;
    ownerVerifiedOnChain: boolean | null;
    nonce: string | null;
    nativeBalanceWei: string | null;
    erc20: {
      configured: boolean;
      address: Address | null;
      symbol: string;
      decimals: number;
      balanceRaw: string | null;
    };
  };
  relayer: {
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
  };
}

export function usePasskeyWallet({ localOnly = false } = {}) {
  const [metadata, setMetadata] = useState<PasskeyWalletMetadata | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [remainingUnlockSec, setRemainingUnlockSec] = useState(0);
  const [activity, setActivity] = useState<WalletActivityRecord[]>([]);
  const [chainState, setChainState] = useState<OnChainWalletStateResponse | null>(null);
  const [loadingChainState, setLoadingChainState] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const reloadLocal = useCallback(() => {
    const meta = loadPasskeyWalletMetadata();
    setMetadata(meta);
    setUnlocked(isWalletSessionUnlocked());
    setRemainingUnlockSec(getWalletSessionRemainingSeconds());
    setActivity(loadActivityRecords());
    setHydrated(true);
    return meta;
  }, []);

  const refreshChainState = useCallback(
    async (overrideMeta?: PasskeyWalletMetadata | null) => {
      const targetMeta = overrideMeta === undefined ? metadata : overrideMeta;
      setLoadingChainState(true);
      try {
        const params = new URLSearchParams();
        if (targetMeta) {
          params.set("qx", targetMeta.ownerPubKeyX);
          params.set("qy", targetMeta.ownerPubKeyY);
          params.set("rpIdHash", targetMeta.rpIdHash);
          params.set("allowedOrigin", targetMeta.allowedOrigin);
          params.set("userSalt", targetMeta.userSalt);
          if (targetMeta.walletAddress) {
            params.set("wallet", targetMeta.walletAddress);
          }
        }
        const res = await fetch(`/api/wallet/state?${params.toString()}`, {
          cache: "no-store"
        });
        if (!res.ok) return;
        const json = (await res.json()) as OnChainWalletStateResponse;
        setChainState(json);

        // Sync verified walletAddress/deployedOnChain into local public metadata if factory derived one
        if (
          targetMeta &&
          json.wallet.predictedMatchesFactory === true &&
          json.wallet.address &&
          (json.wallet.address !== targetMeta.walletAddress ||
            json.wallet.deployed !== targetMeta.deployedOnChain ||
            json.factory.address !== targetMeta.factoryAddress ||
            json.factory.implementationAddress !== targetMeta.implementationAddress)
        ) {
          const updated: PasskeyWalletMetadata = {
            ...targetMeta,
            walletAddress: json.wallet.address,
            factoryAddress: json.factory.address,
            implementationAddress: json.factory.implementationAddress,
            deployedOnChain: json.wallet.deployed
          };
          savePasskeyWalletMetadata(updated);
          setMetadata(updated);
        }
      } catch {
        // Leave last known chainState cleanly
      } finally {
        setLoadingChainState(false);
      }
    },
    [metadata]
  );

  useEffect(() => {
    const meta = reloadLocal();
    if (!localOnly) refreshChainState(meta);
  }, [reloadLocal, localOnly]);

  // Auto-lock session countdown ticker
  useEffect(() => {
    if (!unlocked) return;
    const timer = setInterval(() => {
      const active = isWalletSessionUnlocked();
      const rem = getWalletSessionRemainingSeconds();
      setUnlocked(active);
      setRemainingUnlockSec(rem);
    }, 5000);
    return () => clearInterval(timer);
  }, [unlocked]);

  const setAndSaveMetadata = useCallback(
    (next: PasskeyWalletMetadata) => {
      const saved = savePasskeyWalletMetadata(next);
      if (saved.ok) {
        setMetadata(next);
        markWalletSessionUnlocked();
        setUnlocked(true);
        setRemainingUnlockSec(getWalletSessionRemainingSeconds());
        if (!localOnly) refreshChainState(next);
      }
      return saved;
    },
    [refreshChainState, localOnly]
  );

  const unlockSession = useCallback(() => {
    markWalletSessionUnlocked();
    setUnlocked(true);
    setRemainingUnlockSec(getWalletSessionRemainingSeconds());
  }, []);

  const lockSession = useCallback(() => {
    lockWalletSession();
    setUnlocked(false);
    setRemainingUnlockSec(0);
  }, []);

  const forgetWallet = useCallback(() => {
    clearPasskeyWalletMetadata();
    clearActivityRecords();
    setMetadata(null);
    setUnlocked(false);
    setRemainingUnlockSec(0);
    setActivity([]);
    refreshChainState(null);
  }, [refreshChainState]);

  const recordActivity = useCallback((entry: WalletActivityRecord) => {
    const next = upsertActivityRecord(entry);
    setActivity(next);
    return next;
  }, []);

  const exportMetadata = useCallback(() => {
    if (!metadata) return null;
    return exportWalletMetadataJson(metadata);
  }, [metadata]);

  const importMetadata = useCallback(
    (
      jsonText: string
    ): { ok: boolean; metadata?: PasskeyWalletMetadata; error?: string } => {
      const check = importWalletMetadataJson(jsonText);
      if (!check.ok || !check.metadata) {
        return { ok: false, error: check.error };
      }
      const res = savePasskeyWalletMetadata(check.metadata);
      if (!res.ok) return { ok: false, error: res.error };
      setMetadata(check.metadata);
      refreshChainState(check.metadata);
      return { ok: true, metadata: check.metadata };
    },
    [refreshChainState]
  );

  return {
    metadata,
    unlocked,
    remainingUnlockSec,
    activity,
    chainState,
    loadingChainState,
    hydrated,
    setAndSaveMetadata,
    unlockSession,
    lockSession,
    forgetWallet,
    recordActivity,
    refreshChainState,
    exportMetadata,
    importMetadata
  };
}

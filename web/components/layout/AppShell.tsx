"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  Activity,
  Bot,
  Fuel,
  LayoutDashboard,
  Menu,
  Settings,
  ShieldCheck,
  Wallet,
  X
} from "lucide-react";
import { LighthouseLogo } from "@/components/brand/LighthouseLogo";
import { ThemeSwitcher } from "@/components/layout/ThemeSwitcher";
import { Separator } from "@/components/ui/separator";
import { NetworkContext, useNetworkStatus } from "@/hooks/useNetworkStatus";
import { usePasskeyWallet } from "@/hooks/usePasskeyWallet";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import { cn, shortenAddress } from "@/lib/utils";

interface NavGroup {
  heading: string;
  items: Array<{
    href: string;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: "Main",
    items: [
      { href: "/dashboard", label: "Overview", Icon: LayoutDashboard },
      { href: "/wallet", label: "Wallet", Icon: Wallet },
      { href: "/activity", label: "Activity", Icon: Activity }
    ]
  },
  {
    heading: "Manage",
    items: [
      { href: "/agents", label: "Agents", Icon: Bot },
      { href: "/settings", label: "Settings", Icon: Settings }
    ]
  },
  {
    heading: "Advanced",
    items: [
      { href: "/security-lab", label: "Security Lab", Icon: ShieldCheck },
      { href: "/sponsorship", label: "Gas coverage", Icon: Fuel }
    ]
  }
];

const MOBILE_BAR_ITEMS = [
  { href: "/dashboard", label: "Overview", Icon: LayoutDashboard },
  { href: "/wallet", label: "Wallet", Icon: Wallet },
  { href: "/agents", label: "Agents", Icon: Bot },
  { href: "/activity", label: "Activity", Icon: Activity },
  { href: "/settings", label: "Settings", Icon: Settings }
];

function SidebarContent({
  pathname,
  onNavigate,
  rpcReachable,
  blockNumber
}: {
  pathname: string;
  onNavigate?: () => void;
  rpcReachable: boolean | undefined;
  blockNumber: string | null | undefined;
}) {
  return (
    <div className="flex h-full flex-col justify-between px-4 py-5">
      <div className="space-y-6">
        <Link
          href="/"
          onClick={onNavigate}
          className="block rounded-xl p-1 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <LighthouseLogo />
        </Link>

        <nav aria-label="Primary navigation" className="space-y-5">
          {NAV_GROUPS.map((group) => {
            const links = (
              <div className="space-y-1">
                {group.items.map(({ href, label, Icon }) => {
                  const active = pathname === href || pathname.startsWith(`${href}/`);
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      onClick={onNavigate}
                      className={cn(
                        "relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border border-primary/25 bg-primary/15 text-primary shadow-[0_0_20px_-8px_hsl(var(--primary)/0.65)] before:absolute before:bottom-2 before:left-0 before:top-2 before:w-0.5 before:rounded-full before:bg-primary"
                          : "border border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      )}
                    >
                      <Icon
                        className={cn("h-4 w-4 shrink-0", active && "text-primary")}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </div>
            );
            if (group.heading === "Advanced") {
              return (
                <details key={group.heading} open={group.items.some(item => pathname === item.href)}>
                  <summary className="cursor-pointer px-3 py-2 text-sm text-muted-foreground hover:text-foreground">Advanced tools</summary>
                  {links}
                </details>
              );
            }
            return (
              <div key={group.heading} className="space-y-1.5">
                <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{group.heading}</p>
                {links}
              </div>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 pt-4">
        <Separator className="opacity-70" />
        <div className="relative overflow-hidden rounded-xl border border-border/80 bg-background/60 p-3.5 text-xs backdrop-blur-sm">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-foreground">Pharos Atlantic</span>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium",
                rpcReachable
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  rpcReachable ? "beacon-dot bg-emerald-500" : "bg-amber-500"
                )}
              />
              {rpcReachable === undefined ? "Checking…" : rpcReachable ? "Online" : "Retrying…"}
            </span>
          </div>
          <p className="mt-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
            {blockNumber ? `Block #${blockNumber}` : "Atlantic testnet"}
          </p>
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  title,
  subtitle,
  children
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const { watchedAddress, hydrated: watchedReady } = useWatchedWallet();
  const { metadata, hydrated } = usePasskeyWallet({ localOnly: true });
  const activeAddress = metadata?.walletAddress ?? watchedAddress;
  const status = useNetworkStatus(hydrated && watchedReady, pathname === "/dashboard", activeAddress);
  const network = status.data;
  const reachable = network?.rpcReachable ?? (status.error ? false : undefined);

  return (
    <div className="min-h-screen bg-background text-foreground lighthouse-beacon-surface">
      <div className="mx-auto flex min-h-screen max-w-[1680px]">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-border/70 bg-card/65 backdrop-blur-xl lg:block">
          <div className="sticky top-0 h-screen">
            <SidebarContent
              pathname={pathname}
              rpcReachable={reachable}
              blockNumber={network?.blockNumber}
            />
          </div>
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-6">
          {/* Header Bar */}
          <header className="sticky top-0 z-30 border-b border-border/65 bg-background/75 px-4 py-3.5 backdrop-blur-xl sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {/* Mobile Menu Drawer */}
                <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
                  <DialogPrimitive.Trigger asChild>
                    <button
                      type="button"
                      aria-label="Open navigation menu"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border/80 bg-card/80 text-foreground backdrop-blur-sm hover:border-primary/40 hover:bg-accent lg:hidden"
                    >
                      <Menu className="h-4 w-4" />
                    </button>
                  </DialogPrimitive.Trigger>
                  <DialogPrimitive.Portal>
                    <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm lg:hidden" />
                    <DialogPrimitive.Content
                      aria-label="Mobile navigation"
                      className="fixed inset-y-0 left-0 z-50 w-72 border-r border-border bg-card/95 backdrop-blur-xl shadow-2xl lg:hidden"
                    >
                      <DialogPrimitive.Title className="sr-only">
                        Navigation Menu
                      </DialogPrimitive.Title>
                      <DialogPrimitive.Close
                        aria-label="Close navigation menu"
                        className="absolute right-3 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="h-4 w-4" />
                      </DialogPrimitive.Close>
                      <SidebarContent
                        pathname={pathname}
                        onNavigate={() => setMobileOpen(false)}
                        rpcReachable={reachable}
                        blockNumber={network?.blockNumber}
                      />
                    </DialogPrimitive.Content>
                  </DialogPrimitive.Portal>
                </DialogPrimitive.Root>

                <div>
                  <h1 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                    {title}
                  </h1>
                  {subtitle && (
                    <p className="hidden text-xs text-muted-foreground sm:block">{subtitle}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                <Link
                  href={activeAddress ? "/settings" : "/"}
                  className="hidden items-center gap-2 rounded-full border border-border/80 bg-card/80 px-3 py-1.5 text-xs font-mono text-foreground backdrop-blur-sm transition-all hover:border-primary/50 hover:shadow-[0_0_16px_-6px_hsl(var(--primary)/0.5)] sm:inline-flex"
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      activeAddress ? "beacon-dot bg-primary" : "bg-muted-foreground/50"
                    )}
                  />
                  <span>
                    {activeAddress
                      ? shortenAddress(activeAddress)
                      : metadata
                        ? "Passkey (Undeployed)"
                        : "Connect wallet"}
                  </span>
                </Link>

                <span className="hidden text-xs text-muted-foreground min-[460px]:inline">{reachable === false ? "Reconnecting…" : "Atlantic testnet"}</span>

                <ThemeSwitcher className="max-[380px]:hidden" />
              </div>
            </div>
          </header>

          {/* Route Workspace */}
          <main key={pathname} className="page-entrance mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8"><NetworkContext.Provider value={status}>{children}</NetworkContext.Provider></main>
        </div>
      </div>

      {/* Mobile Bottom Quick Nav */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border/80 bg-card/90 px-1 py-1.5 backdrop-blur-xl lg:hidden"
      >
        {MOBILE_BAR_ITEMS.map(({ href, label, Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors",
                active
                  ? "text-primary before:absolute before:top-0 before:h-0.5 before:w-6 before:rounded-full before:bg-primary"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

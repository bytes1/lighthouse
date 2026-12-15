import type { Metadata } from "next";
import { ThemeProvider } from "@/components/layout/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lighthouse — Secure your assets. Empower your agents.",
  description:
    "Passkey-controlled Pharos smart wallet and unified secp256k1 GasKey architecture with native 0x53 sponsorship verification.",
  icons: {
    icon: "/lighthouse-mark.svg",
    shortcut: "/lighthouse-mark.svg"
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { QrCode } from "lucide-react";

export function ReceiveQrCode({ address }: { address: string | null }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!address) {
      setDataUrl(null);
      return;
    }
    QRCode.toDataURL(address, {
      width: 176,
      margin: 1,
      color: { dark: "#061124", light: "#FFFFFF" }
    })
      .then((url: string) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [address]);

  if (!address) {
    return (
      <div className="flex h-44 w-44 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 p-4 text-center text-[11px] text-muted-foreground">
        <QrCode className="mb-2 h-6 w-6 opacity-60" />
        <span>WALLET NOT DEPLOYED</span>
        <span className="mt-1">Deploy wallet factory to derive a live address.</span>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center rounded-2xl border border-border bg-white p-3 shadow-sm">
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`Wallet QR code for ${address}`}
          width={168}
          height={168}
          className="h-42 w-42 rounded-lg"
        />
      ) : (
        <div className="flex h-40 w-40 items-center justify-center text-xs text-slate-500">
          Generating QR...
        </div>
      )}
    </div>
  );
}

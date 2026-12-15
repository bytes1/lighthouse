import React from "react";
import { cn } from "@/lib/utils";

export function LighthouseLogo({
  className,
  showTagline = false
}: {
  className?: string;
  showTagline?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <svg
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden="true"
        className="h-9 w-9 shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="38"
          height="38"
          rx="11"
          className="fill-card stroke-border"
          strokeWidth="1.5"
        />
        <circle cx="20" cy="13.5" r="2.7" className="fill-primary" />
        <path d="M7.5 13.5L15.8 12.5V14.5L7.5 13.5Z" className="fill-primary/40" />
        <path d="M32.5 13.5L24.2 12.5V14.5L32.5 13.5Z" className="fill-primary/40" />
        <rect
          x="16.2"
          y="10.2"
          width="7.6"
          height="6.4"
          rx="1.5"
          className="stroke-primary"
          strokeWidth="1.5"
        />
        <path
          d="M16.5 16.8L14.5 31H25.5L23.5 16.8"
          className="stroke-foreground"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path d="M12.5 31H27.5" className="stroke-primary" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <div className="flex flex-col">
        <span className="text-[15px] font-semibold tracking-tight text-foreground">
          Lighthouse
        </span>
        {showTagline && (
          <span className="text-[11px] text-muted-foreground">
            Secure your assets. Empower your agents.
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Architectural Passkey Shield-Key-Beacon emblem inspired by the reference passkey view,
 * uniting P-256 hardware custody and autonomous GasKey navigation.
 */
export function PasskeyBeaconEmblem({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 220 176"
      fill="none"
      aria-hidden="true"
      className={cn("h-40 w-52", className)}
    >
      <defs>
        <radialGradient id="beaconHalo" cx="50%" cy="48%" r="50%">
          <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.24" />
          <stop offset="65%" stopColor="#0EA5E9" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#050B16" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="shieldBody" x1="110" y1="26" x2="110" y2="146" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#0F264C" stopOpacity="0.88" />
        </linearGradient>
      </defs>

      <circle cx="110" cy="88" r="76" fill="url(#beaconHalo)" />

      {/* Dotted orbital ring */}
      <ellipse
        cx="110"
        cy="88"
        rx="88"
        ry="34"
        transform="rotate(-21 110 88)"
        stroke="#38BDF8"
        strokeOpacity="0.34"
        strokeWidth="1.25"
        strokeDasharray="3 5"
      />
      <ellipse
        cx="110"
        cy="88"
        rx="68"
        ry="24"
        transform="rotate(14 110 88)"
        stroke="#93C5FD"
        strokeOpacity="0.18"
        strokeWidth="1"
        strokeDasharray="2 5"
      />

      {/* Beacon coordinate sparks */}
      <circle cx="42" cy="112" r="2.5" fill="#38BDF8" fillOpacity="0.65" />
      <path d="M174 44V52M170 48H178" stroke="#67E8F9" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M52 38V44M49 41H55" stroke="#93C5FD" strokeOpacity="0.7" strokeWidth="1.3" strokeLinecap="round" />

      {/* Outer Shield */}
      <path
        d="M110 28L152 44.5V82.5C152 112.5 133.5 135.2 110 146C86.5 135.2 68 112.5 68 82.5V44.5L110 28Z"
        fill="url(#shieldBody)"
        stroke="#38BDF8"
        strokeOpacity="0.55"
        strokeWidth="1.75"
      />

      {/* Lighthouse Beacon Crown Light Beams */}
      <path d="M74 62L99 57.5V62.5L74 62Z" fill="#22D3EE" fillOpacity="0.28" />
      <path d="M146 62L121 57.5V62.5L146 62Z" fill="#22D3EE" fillOpacity="0.28" />

      {/* Passkey Icon inside Shield */}
      <circle cx="110" cy="70" r="14" stroke="#22D3EE" strokeWidth="5.5" fill="#081529" />
      <circle cx="110" cy="70" r="3.5" fill="#67E8F9" />
      <path d="M110 84V119" stroke="#22D3EE" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M110 105H122" stroke="#22D3EE" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M110 116H119" stroke="#22D3EE" strokeWidth="5.5" strokeLinecap="round" />
    </svg>
  );
}

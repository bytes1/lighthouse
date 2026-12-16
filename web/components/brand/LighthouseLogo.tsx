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

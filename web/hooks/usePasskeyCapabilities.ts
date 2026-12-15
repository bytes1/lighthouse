"use client";

import { useEffect, useState } from "react";

export interface PasskeyCapabilities {
  checked: boolean;
  isSecureContext: boolean;
  webAuthnSupported: boolean;
  platformAuthenticatorAvailable: boolean | null;
}

export function usePasskeyCapabilities(): PasskeyCapabilities {
  const [caps, setCaps] = useState<PasskeyCapabilities>({
    checked: false,
    isSecureContext: false,
    webAuthnSupported: false,
    platformAuthenticatorAvailable: null
  });

  useEffect(() => {
    let active = true;
    const isSecureContext = typeof window !== "undefined" ? Boolean(window.isSecureContext) : false;
    const webAuthnSupported =
      typeof window !== "undefined" && typeof window.PublicKeyCredential !== "undefined";

    async function checkPlatform() {
      if (!webAuthnSupported || !window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
        if (active) {
          setCaps({
            checked: true,
            isSecureContext,
            webAuthnSupported,
            platformAuthenticatorAvailable: false
          });
        }
        return;
      }

      try {
        const available =
          await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        if (active) {
          setCaps({
            checked: true,
            isSecureContext,
            webAuthnSupported,
            platformAuthenticatorAvailable: available
          });
        }
      } catch {
        if (active) {
          setCaps({
            checked: true,
            isSecureContext,
            webAuthnSupported,
            platformAuthenticatorAvailable: null
          });
        }
      }
    }

    checkPlatform();
    return () => {
      active = false;
    };
  }, []);

  return caps;
}

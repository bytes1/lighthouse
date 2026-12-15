"use client";

import { type Hex, bytesToHex, hexToBytes, isHex } from "viem";
import {
  computeRpIdHash,
  encodeBase64Url,
  encodeWebAuthnAssertion,
  parseSpkiP256PublicKey,
  type WebAuthnAssertion
} from "@lighthouse/sdk";

export interface PasskeyRegistrationResult {
  credentialIdHex: Hex;
  credentialIdBase64Url: string;
  ownerPubKeyX: Hex;
  ownerPubKeyY: Hex;
  rpId: string;
  rpIdHash: Hex;
  allowedOrigin: string;
  userSalt: Hex;
}

export interface PasskeyAuthenticationResult {
  credentialIdHex: Hex;
  challengeHex: Hex;
  assertion: WebAuthnAssertion;
  authenticatedAt: string;
}

export function formatWebAuthnError(err: unknown): string {
  if (err && typeof err === "object" && "name" in err) {
    const name = String((err as { name: string }).name);
    const msg = "message" in err ? String((err as { message: string }).message) : "";
    if (name === "NotAllowedError" || name === "AbortError") {
      return "Passkey prompt was cancelled or timed out. No signature was captured.";
    }
    if (name === "InvalidStateError") {
      return "A passkey for this account already exists on this authenticator.";
    }
    if (name === "NotSupportedError") {
      return "This browser or device does not support P-256 (ES256) WebAuthn passkeys.";
    }
    if (name === "SecurityError") {
      return "WebAuthn requires a secure context (HTTPS or http://localhost) and matching RP ID.";
    }
    return msg || `WebAuthn error (${name})`;
  }
  return err instanceof Error ? err.message : "Unknown passkey error";
}

function assertBrowserWebAuthn(): void {
  if (typeof window === "undefined") {
    throw new Error("Passkeys are only available in a browser context.");
  }
  if (!window.isSecureContext) {
    throw new Error("WebAuthn requires a secure context (HTTPS or http://localhost).");
  }
  if (typeof window.PublicKeyCredential === "undefined" || !navigator.credentials) {
    throw new Error("This browser does not support WebAuthn PublicKeyCredential.");
  }
}

export function generateRandomBytes32(): Hex {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function registerBrowserPasskey(options?: {
  label?: string;
}): Promise<PasskeyRegistrationResult> {
  assertBrowserWebAuthn();

  const rpId = window.location.hostname;
  const allowedOrigin = window.location.origin;
  const userId = new Uint8Array(16);
  const challenge = new Uint8Array(32);
  const userSaltBytes = new Uint8Array(32);
  crypto.getRandomValues(userId);
  crypto.getRandomValues(challenge);
  crypto.getRandomValues(userSaltBytes);

  const displayName = options?.label?.trim() || "Lighthouse Owner";

  const credential = (await navigator.credentials.create({
    publicKey: {
      rp: { name: "Lighthouse Smart Wallet", id: rpId },
      user: {
        id: userId,
        name: `${displayName.toLowerCase().replace(/[^a-z0-9]/g, "") || "owner"}@lighthouse.local`,
        displayName
      },
      challenge,
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "required"
      },
      timeout: 60_000,
      attestation: "none"
    }
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error("Browser returned empty passkey credential.");
  }

  const response = credential.response as AuthenticatorAttestationResponse;
  const clientDataText = new TextDecoder("utf-8", { fatal: true }).decode(response.clientDataJSON);
  const clientData = JSON.parse(clientDataText) as {
    type?: string;
    challenge?: string;
    origin?: string;
  };

  if (clientData.type !== "webauthn.create") {
    throw new Error(`Unexpected WebAuthn ceremony type: ${clientData.type ?? "unknown"}`);
  }
  if (clientData.origin !== allowedOrigin) {
    throw new Error(`WebAuthn origin mismatch: expected ${allowedOrigin}, got ${clientData.origin}`);
  }
  if (clientData.challenge !== encodeBase64Url(challenge)) {
    throw new Error("WebAuthn registration challenge mismatch.");
  }

  const spkiBuffer = response.getPublicKey?.();
  if (!spkiBuffer) {
    throw new Error("Browser did not return P-256 SPKI public key coordinates.");
  }

  const { qx, qy } = parseSpkiP256PublicKey(new Uint8Array(spkiBuffer));
  const rawIdBytes = new Uint8Array(credential.rawId);

  return {
    credentialIdHex: bytesToHex(rawIdBytes),
    credentialIdBase64Url: encodeBase64Url(rawIdBytes),
    ownerPubKeyX: qx,
    ownerPubKeyY: qy,
    rpId,
    rpIdHash: computeRpIdHash(rpId),
    allowedOrigin,
    userSalt: bytesToHex(userSaltBytes)
  };
}

export async function authenticateBrowserPasskey(options?: {
  credentialIdHex?: Hex;
  rpId?: string;
  challengeBytes32?: Hex;
}): Promise<PasskeyAuthenticationResult> {
  assertBrowserWebAuthn();

  const rpId = options?.rpId || window.location.hostname;
  const expectedOrigin = window.location.origin;

  let challengeBytes: Uint8Array;
  let challengeHex: Hex;
  if (options?.challengeBytes32) {
    if (!isHex(options.challengeBytes32)) {
      throw new Error("Challenge must be 32-byte hex.");
    }
    challengeBytes = hexToBytes(options.challengeBytes32);
    if (challengeBytes.length !== 32) {
      throw new Error("Challenge must be exactly 32 bytes.");
    }
    challengeHex = options.challengeBytes32;
  } else {
    challengeBytes = new Uint8Array(32);
    crypto.getRandomValues(challengeBytes);
    challengeHex = bytesToHex(challengeBytes);
  }

  const allowCredentials: PublicKeyCredentialDescriptor[] = options?.credentialIdHex
    ? [{ type: "public-key", id: Uint8Array.from(hexToBytes(options.credentialIdHex)) }]
    : [];

  const assertionCred = (await navigator.credentials.get({
    publicKey: {
      challenge: Uint8Array.from(challengeBytes),
      rpId,
      allowCredentials,
      userVerification: "required",
      timeout: 60_000
    }
  })) as PublicKeyCredential | null;

  if (!assertionCred) {
    throw new Error("Browser returned empty passkey assertion.");
  }

  const response = assertionCred.response as AuthenticatorAssertionResponse;
  const assertion = encodeWebAuthnAssertion({
    authenticatorData: new Uint8Array(response.authenticatorData),
    clientDataJSON: new Uint8Array(response.clientDataJSON),
    signatureDer: new Uint8Array(response.signature)
  });

  const parsedClient = JSON.parse(assertion.clientDataJSON) as {
    type?: string;
    challenge?: string;
    origin?: string;
  };
  if (parsedClient.type !== "webauthn.get") {
    throw new Error(`Invalid WebAuthn assertion type: ${parsedClient.type ?? "unknown"}`);
  }
  if (parsedClient.origin !== expectedOrigin) {
    throw new Error(`WebAuthn origin mismatch: expected ${expectedOrigin}`);
  }
  if (parsedClient.challenge !== encodeBase64Url(challengeBytes)) {
    throw new Error("WebAuthn assertion challenge mismatch.");
  }

  return {
    credentialIdHex: bytesToHex(new Uint8Array(assertionCred.rawId)),
    challengeHex,
    assertion,
    authenticatedAt: new Date().toISOString()
  };
}

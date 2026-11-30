import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Sandbox webhook signature (Stripe-style): header `X-Ota-Signature: t=<unix seconds>,v1=<hex>`,
 * where `v1 = HMAC-SHA256(secret, "<t>.<rawBody>")`. Signing the timestamp lets the receiver
 * reject replays outside a tolerance window.
 */
export const SANDBOX_SIGNATURE_HEADER = "x-ota-signature";
export const SANDBOX_SIGNATURE_TOLERANCE_S = 300;

export interface ParsedSignatureHeader {
  timestamp: number;
  signature: string;
}

function hmacHex(secret: string, body: Buffer | string, timestamp: number): string {
  return createHmac("sha256", secret).update(`${timestamp}.`).update(body).digest("hex");
}

/** The full header value for `body` signed at `timestamp` (unix seconds). Tests + dev script. */
export function signSandboxPayload(
  secret: string,
  body: Buffer | string,
  timestamp: number = Math.floor(Date.now() / 1000),
): string {
  return `t=${timestamp},v1=${hmacHex(secret, body, timestamp)}`;
}

/** `t=<int>,v1=<hex>` (any order, extra parts ignored) → its values; null when malformed. */
export function parseSignatureHeader(header: string | undefined): ParsedSignatureHeader | null {
  if (!header) return null;
  let timestamp: number | null = null;
  let signature: string | null = null;
  for (const part of header.split(",")) {
    const [key, value] = part.trim().split("=", 2);
    if (key === "t" && value && /^\d{1,12}$/.test(value)) timestamp = Number(value);
    if (key === "v1" && value && /^[0-9a-f]+$/i.test(value)) signature = value.toLowerCase();
  }
  return timestamp === null || signature === null ? null : { timestamp, signature };
}

/**
 * True only for a well-formed header, a timestamp within the tolerance of `nowSeconds` and an
 * HMAC equal to the expected one (constant-time compare). Never throws.
 */
export function verifySandboxSignature(
  secret: string,
  rawBody: Buffer,
  header: string | undefined,
  nowSeconds: number,
): boolean {
  const parsed = parseSignatureHeader(header);
  if (!parsed) return false;
  if (Math.abs(nowSeconds - parsed.timestamp) > SANDBOX_SIGNATURE_TOLERANCE_S) return false;
  const expected = Buffer.from(hmacHex(secret, rawBody, parsed.timestamp), "hex");
  const received = Buffer.from(parsed.signature, "hex");
  if (received.length !== expected.length) return false;
  return timingSafeEqual(received, expected);
}

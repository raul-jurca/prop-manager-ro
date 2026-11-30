import { OtaPlatform } from "@prisma/client";

const PLATFORMS: readonly string[] = Object.values(OtaPlatform);

export function isOtaPlatform(value: string): value is OtaPlatform {
  return PLATFORMS.includes(value);
}

/** Comma-separated list (`OTA_SANDBOX_FAIL_PLATFORMS`) → trimmed, non-blank entries. */
export function splitPlatformList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

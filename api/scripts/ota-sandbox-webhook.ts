/**
 * Sends a signed sandbox OTA webhook to the local API (api/CLAUDE.md §3 OTA "Webhooks").
 *
 *   npm run ota:webhook -- --platform Booking --listing sbx-booking-<listingId> \
 *     --type booking.created --ref R-100 --arrival 2026-12-10 --departure 2026-12-13 --total 900
 *
 * Types: booking.created | booking.modified | booking.cancelled | listing.status.
 * The secret is OTA_SANDBOX_WEBHOOK_SECRET from api/.env (or the environment; --secret overrides
 * it, e.g. to try a wrong one). The target is http://localhost:${PORT}/api (--url overrides it).
 * Dev tooling only: excluded from the Nest build.
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { addDays, toDateKey } from "../src/common/utils/date-only";
import { isOtaPlatform } from "../src/modules/ota/adapters/ota-platform-list";
import {
  SANDBOX_SIGNATURE_HEADER,
  signSandboxPayload,
} from "../src/modules/ota/adapters/sandbox-signature";

const TYPES = ["booking.created", "booking.modified", "booking.cancelled", "listing.status"];

function parseArgs(argv: string[]): Map<string, string> {
  const args = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith("--")) throw new Error(`Unexpected argument "${key}"`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${key} needs a value`);
    args.set(key.slice(2), value);
    i++;
  }
  return args;
}

function isoDay(offsetDays: number): string {
  return toDateKey(addDays(new Date(), offsetDays));
}

function buildEvent(args: Map<string, string>, type: string, listing: string): object {
  const event: Record<string, unknown> = {
    id: args.get("event-id") ?? `evt_${randomUUID()}`,
    type,
    listing_id: listing,
  };
  const ref = args.get("ref") ?? "R-100";
  if (type === "booking.created" || type === "booking.modified") {
    event.reservation = {
      id: ref,
      guest: { name: args.get("guest") ?? "Sandbox Guest", email: args.get("email") ?? null },
      arrival: args.get("arrival") ?? isoDay(10),
      departure: args.get("departure") ?? isoDay(13),
      total: Number(args.get("total") ?? 900),
      currency: args.get("currency") ?? "RON",
    };
  } else if (type === "booking.cancelled") {
    event.reservation = { id: ref };
    event.reason = args.get("reason") ?? null;
  } else {
    event.status = args.get("status") ?? "active";
    event.message = args.get("message") ?? null;
  }
  return event;
}

async function main(): Promise<void> {
  const envFile = resolve(__dirname, "../.env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const args = parseArgs(process.argv.slice(2));
  const platform = args.get("platform") ?? "Booking";
  const type = args.get("type") ?? "booking.created";
  const listing = args.get("listing");
  if (!isOtaPlatform(platform)) throw new Error("--platform must be an OtaPlatform (e.g. Booking)");
  if (!TYPES.includes(type)) throw new Error(`--type must be one of ${TYPES}`);
  if (!listing) throw new Error("--listing <channel externalId> is required");
  const secret = args.get("secret") ?? process.env.OTA_SANDBOX_WEBHOOK_SECRET;
  if (!secret) throw new Error("OTA_SANDBOX_WEBHOOK_SECRET is not set (api/.env) and no --secret");

  const body = JSON.stringify({ events: [buildEvent(args, type, listing)] });
  const base = args.get("url") ?? `http://localhost:${process.env.PORT ?? "7003"}/api`;
  const url = `${base}/ota/webhooks/${platform}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [SANDBOX_SIGNATURE_HEADER]: signSandboxPayload(secret, body),
    },
    body,
  });
  console.log(`POST ${url} → ${res.status}`);
  console.log(JSON.stringify(await res.json().catch(() => null), null, 2));
  if (!res.ok) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});

import { Logger } from "@nestjs/common";
import { OtaPlatform } from "@prisma/client";
import { isDateOnly } from "../../../common/utils/date-only";
import {
  OtaAdapterError,
  OtaChannelAdapter,
  OtaPushInput,
  OtaPushResult,
  OtaWebhookEvent,
  OtaWebhookPayloadError,
  OtaWebhookRequest,
} from "./ota-channel-adapter";
import { SANDBOX_SIGNATURE_HEADER, verifySandboxSignature } from "./sandbox-signature";

export interface SandboxOtaAdapterOptions {
  /** Platforms whose push always fails with a retryable error (`OTA_SANDBOX_FAIL_PLATFORMS`). */
  failPlatforms: readonly OtaPlatform[];
  /** Simulated channel latency per push (`OTA_SANDBOX_LATENCY_MS`). */
  latencyMs: number;
  /** `OTA_SANDBOX_WEBHOOK_SECRET`; null disables inbound webhooks. */
  webhookSecret: string | null;
  /** Clock in ms, injectable for tests. */
  now?: () => number;
}

/** At most this many events per webhook request (api/CLAUDE.md §3 OTA). */
export const SANDBOX_MAX_WEBHOOK_EVENTS = 50;

/**
 * Deterministic, network-free stand-in for a channel connector. Push succeeds unless the
 * platform is configured to fail or the listing would fail partner validation; webhooks are
 * signed with `OTA_SANDBOX_WEBHOOK_SECRET` (see sandbox-signature.ts) and use the sandbox
 * payload documented in api/CLAUDE.md §3 OTA.
 */
export class SandboxOtaAdapter implements OtaChannelAdapter {
  readonly mode = "sandbox" as const;
  private readonly logger = new Logger(SandboxOtaAdapter.name);
  private readonly now: () => number;

  constructor(
    readonly platform: OtaPlatform,
    private readonly options: SandboxOtaAdapterOptions,
  ) {
    this.now = options.now ?? Date.now;
  }

  get webhooksEnabled(): boolean {
    return !!this.options.webhookSecret;
  }

  async pushListing(input: OtaPushInput): Promise<OtaPushResult> {
    if (this.options.latencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.options.latencyMs));
    }
    if (this.options.failPlatforms.includes(this.platform)) {
      throw new OtaAdapterError(`Sandbox: ${this.platform} rejected the listing`, {
        retryable: true,
      });
    }
    const { listing } = input;
    if (!listing.title.trim() || listing.photoUrls.length === 0) {
      throw new OtaAdapterError("Sandbox: listing has no title/photos", { retryable: false });
    }
    return {
      externalId: input.externalId ?? `sbx-${this.platform.toLowerCase()}-${listing.listingId}`,
    };
  }

  unpublishListing(input: { externalId: string; organizationId: string }): Promise<void> {
    this.logger.debug(`Sandbox: unpublished ${input.externalId} from ${this.platform}`);
    return Promise.resolve();
  }

  verifyWebhook(req: OtaWebhookRequest): boolean {
    const secret = this.options.webhookSecret;
    if (!secret) return false;
    return verifySandboxSignature(
      secret,
      req.rawBody,
      req.headers[SANDBOX_SIGNATURE_HEADER],
      Math.floor(this.now() / 1000),
    );
  }

  parseWebhook(req: OtaWebhookRequest): OtaWebhookEvent[] {
    let body: unknown;
    try {
      body = JSON.parse(req.rawBody.toString("utf8"));
    } catch {
      throw new OtaWebhookPayloadError("Body is not valid JSON");
    }
    const events = isRecord(body) ? body.events : undefined;
    if (!Array.isArray(events) || events.length === 0) {
      throw new OtaWebhookPayloadError("`events` must be a non-empty array");
    }
    if (events.length > SANDBOX_MAX_WEBHOOK_EVENTS) {
      throw new OtaWebhookPayloadError(`At most ${SANDBOX_MAX_WEBHOOK_EVENTS} events per request`);
    }
    return events.map((event, i) => parseSandboxEvent(event, `events[${i}]`));
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, path: string, max = 200): string {
  if (typeof value !== "string" || value.trim() === "" || value.length > max) {
    throw new OtaWebhookPayloadError(`\`${path}\` must be a non-empty string (≤ ${max} chars)`);
  }
  return value.trim();
}

function optionalString(value: unknown, path: string, max = 500): string | null {
  if (value === undefined || value === null || value === "") return null;
  return requireString(value, path, max);
}

function requireRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) throw new OtaWebhookPayloadError(`\`${path}\` must be an object`);
  return value;
}

function requireDate(value: unknown, path: string): string {
  if (!isDateOnly(value)) {
    throw new OtaWebhookPayloadError(`\`${path}\` must be a valid date (YYYY-MM-DD)`);
  }
  return value;
}

function parseSandboxEvent(raw: unknown, path: string): OtaWebhookEvent {
  const event = requireRecord(raw, path);
  const eventId = requireString(event.id, `${path}.id`);
  const externalListingId = requireString(event.listing_id, `${path}.listing_id`);

  switch (event.type) {
    case "booking.created":
    case "booking.modified": {
      const reservation = requireRecord(event.reservation, `${path}.reservation`);
      const guest = requireRecord(reservation.guest, `${path}.reservation.guest`);
      const total = reservation.total;
      if (typeof total !== "number" || !Number.isFinite(total) || total < 0) {
        throw new OtaWebhookPayloadError(`\`${path}.reservation.total\` must be a number ≥ 0`);
      }
      const currency = requireString(reservation.currency, `${path}.reservation.currency`, 3);
      if (!/^[A-Z]{3}$/.test(currency)) {
        throw new OtaWebhookPayloadError(
          `\`${path}.reservation.currency\` must be an ISO 4217 code`,
        );
      }
      return {
        eventId,
        type: "booking.upsert",
        externalListingId,
        booking: {
          externalRef: requireString(reservation.id, `${path}.reservation.id`),
          guestName: requireString(guest.name, `${path}.reservation.guest.name`),
          guestEmail: optionalString(guest.email, `${path}.reservation.guest.email`, 320),
          checkIn: requireDate(reservation.arrival, `${path}.reservation.arrival`),
          checkOut: requireDate(reservation.departure, `${path}.reservation.departure`),
          totalAmount: Math.round(total),
          currency,
        },
      };
    }
    case "booking.cancelled": {
      const reservation = requireRecord(event.reservation, `${path}.reservation`);
      return {
        eventId,
        type: "booking.cancel",
        externalListingId,
        externalRef: requireString(reservation.id, `${path}.reservation.id`),
        reason: optionalString(event.reason, `${path}.reason`),
      };
    }
    case "listing.status": {
      if (event.status !== "active" && event.status !== "error") {
        throw new OtaWebhookPayloadError(`\`${path}.status\` must be "active" or "error"`);
      }
      return {
        eventId,
        type: "channel.status",
        externalListingId,
        state: event.status === "active" ? "SYNCED" : "FAILED",
        message: optionalString(event.message, `${path}.message`),
      };
    }
    default:
      throw new OtaWebhookPayloadError(`\`${path}.type\` is not a supported event type`);
  }
}

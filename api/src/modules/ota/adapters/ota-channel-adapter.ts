import { OtaPlatform } from "@prisma/client";
import { OtaSyncJobData } from "../ota.types";

/**
 * Contract every OTA channel connector implements (api/CLAUDE.md §3 OTA). The processor, the
 * service and (step 7.2) the webhook receiver only talk to this interface, so a real connector
 * plugs in through the `OTA_ADAPTERS` factory without touching them.
 */

/** What a channel needs to create / update a listing. Read by the worker, never from a request. */
export interface OtaListingSnapshot {
  listingId: string;
  organizationId: string;
  title: string;
  description: string | null;
  propertyName: string;
  city: string | null;
  /** Whole currency units (`ListingPricing.defaultPrice`); null when pricing is not set. */
  basePrice: number | null;
  currency: string;
  /** Ordered by `ListingPhoto.position`. */
  photoUrls: string[];
  amenities: string[];
}

export interface OtaPushInput {
  otaSyncId: string;
  trigger: OtaSyncJobData["trigger"];
  /** The channel's listing id from a previous push, or null on the first one. */
  externalId: string | null;
  listing: OtaListingSnapshot;
}

export interface OtaPushResult {
  externalId: string;
}

/** A normalised inbound event. Amounts are whole currency units; dates are "YYYY-MM-DD". */
export type OtaWebhookEvent =
  | {
      eventId: string;
      type: "booking.upsert";
      externalListingId: string;
      booking: {
        externalRef: string;
        guestName: string;
        guestEmail: string | null;
        checkIn: string;
        checkOut: string;
        totalAmount: number;
        currency: string;
      };
    }
  | {
      eventId: string;
      type: "booking.cancel";
      externalListingId: string;
      externalRef: string;
      reason: string | null;
    }
  | {
      eventId: string;
      type: "channel.status";
      externalListingId: string;
      state: "SYNCED" | "FAILED";
      message: string | null;
    };

export interface OtaWebhookRequest {
  headers: Record<string, string | undefined>;
  rawBody: Buffer;
}

export type OtaAdapterMode = "sandbox" | "live";

export interface OtaChannelAdapter {
  readonly platform: OtaPlatform;
  readonly mode: OtaAdapterMode;
  /** False when inbound webhooks cannot be verified (no secret configured): the receiver answers 503. */
  readonly webhooksEnabled: boolean;
  /** Create or update the listing on the channel; returns the channel's listing id. Throw to fail the job. */
  pushListing(input: OtaPushInput): Promise<OtaPushResult>;
  /** Best effort: take the listing off the channel. Never throws for "already gone". */
  unpublishListing(input: { externalId: string; organizationId: string }): Promise<void>;
  /** Signature hook: true only when the request is authentic. Must be timing-safe and never throw. */
  verifyWebhook(req: OtaWebhookRequest): boolean;
  /** Normalise a verified payload. Throws OtaWebhookPayloadError for malformed bodies. */
  parseWebhook(req: OtaWebhookRequest): OtaWebhookEvent[];
}

/**
 * A channel call failed. `retryable: false` means retrying cannot help (validation, credentials):
 * the processor discards the job instead of letting BullMQ retry it.
 */
export class OtaAdapterError extends Error {
  readonly retryable: boolean;

  constructor(message: string, options: { retryable: boolean }) {
    super(message);
    this.name = "OtaAdapterError";
    this.retryable = options.retryable;
  }
}

/** A verified webhook body does not match the channel's payload format (→ 400 VALIDATION_ERROR). */
export class OtaWebhookPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OtaWebhookPayloadError";
  }
}

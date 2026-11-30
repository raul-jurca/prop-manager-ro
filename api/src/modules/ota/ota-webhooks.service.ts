import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { OtaPlatform, OtaSyncState, OtaWebhookEventStatus } from "@prisma/client";
import { BookingsService } from "../bookings/bookings.service";
import { OtaAdapterRegistry } from "./adapters/ota-adapter.registry";
import {
  OtaChannelAdapter,
  OtaWebhookEvent,
  OtaWebhookPayloadError,
} from "./adapters/ota-channel-adapter";
import { OtaChannelUpdate, OtaRepository } from "./ota.repository";
import { OTA_REALTIME, OtaRealtimeEmitter } from "./ota.types";
import { OtaWebhookChannel, OtaWebhooksRepository } from "./ota-webhooks.repository";

/** What the controller hands over from the HTTP request. */
export interface OtaWebhookRequestContext {
  /** Exact request bytes (`rawBody: true`); undefined when the body was not parsed as JSON. */
  rawBody: Buffer | undefined;
  headers: Record<string, string | undefined>;
  ip: string | null;
  userAgent: string | null;
}

export type OtaWebhookResultStatus = "processed" | "duplicate" | "ignored" | "failed";

export interface OtaWebhookEventResult {
  eventId: string;
  status: OtaWebhookResultStatus;
  bookingId?: string;
  /** Why an event was ignored or failed (no guest data). */
  message?: string;
}

/** `POST /api/ota/webhooks/:platform` → `{ data: OtaWebhookSummary }`. */
export interface OtaWebhookSummary {
  received: number;
  processed: number;
  duplicates: number;
  ignored: number;
  failed: number;
  results: OtaWebhookEventResult[];
}

export const OTA_WEBHOOK_AUDIT_ACTIONS = {
  "booking.upsert": "ota.webhook.booking_import",
  "booking.cancel": "ota.webhook.booking_cancel",
  "channel.status": "ota.webhook.channel_status",
} as const satisfies Record<OtaWebhookEvent["type"], string>;

/** Outcome of one claimed event, before it is recorded. */
interface EventOutcome {
  status: Exclude<OtaWebhookEventStatus, "PROCESSING">;
  message?: string;
  bookingId?: string;
  /** Present for PROCESSED / FAILED events: the audit row's entity and `after.result`. */
  audit?: { entity: "Booking" | "OtaSync"; entityId: string | null; result: string };
}

const RESULT_STATUS: Record<EventOutcome["status"], OtaWebhookResultStatus> = {
  PROCESSED: "processed",
  IGNORED: "ignored",
  FAILED: "failed",
};

/**
 * Inbound OTA webhooks (api/CLAUDE.md §3 OTA "Webhooks"). The request is checked in order —
 * webhooks enabled (503), raw body present (400), signature (401), payload (400) — then each event
 * is handled on its own: dedupe on `(platform, eventId)`, resolve the channel by its external
 * listing id, then import / cancel the booking or apply the channel status. Business failures are
 * recorded per event and still answer 200, so the channel does not retry what cannot succeed.
 */
@Injectable()
export class OtaWebhooksService {
  private readonly logger = new Logger(OtaWebhooksService.name);

  constructor(
    private readonly adapters: OtaAdapterRegistry,
    private readonly repo: OtaWebhooksRepository,
    private readonly channels: OtaRepository,
    private readonly bookings: BookingsService,
    @Inject(OTA_REALTIME) private readonly realtime: OtaRealtimeEmitter,
  ) {}

  async receive(platform: OtaPlatform, req: OtaWebhookRequestContext): Promise<OtaWebhookSummary> {
    const adapter = this.enabledAdapter(platform);
    const rawBody = req.rawBody;
    if (!rawBody || rawBody.length === 0) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "A JSON request body is required.",
      });
    }
    const signed = { headers: req.headers, rawBody };
    if (!adapter.verifyWebhook(signed)) {
      this.logger.warn(`Rejected ${platform} webhook from ${req.ip ?? "unknown"}: bad signature`);
      throw new UnauthorizedException({
        code: "INVALID_SIGNATURE",
        message: "The webhook signature is invalid.",
      });
    }
    let events: OtaWebhookEvent[];
    try {
      events = adapter.parseWebhook(signed);
    } catch (err: unknown) {
      if (err instanceof OtaWebhookPayloadError) {
        throw new BadRequestException({ code: "VALIDATION_ERROR", message: err.message });
      }
      throw err;
    }

    // Sequential: two events of one request may touch the same booking (created → modified).
    const results: OtaWebhookEventResult[] = [];
    for (const event of events) {
      results.push(await this.handleEvent(platform, event, req));
    }
    const count = (status: OtaWebhookResultStatus): number =>
      results.filter((r) => r.status === status).length;
    return {
      received: events.length,
      processed: count("processed"),
      duplicates: count("duplicate"),
      ignored: count("ignored"),
      failed: count("failed"),
      results,
    };
  }

  /** The platform's adapter, or 503 OTA_WEBHOOKS_DISABLED (no adapter / no webhook secret). */
  private enabledAdapter(platform: OtaPlatform): OtaChannelAdapter {
    const adapter = this.adapters.find(platform);
    if (!adapter?.webhooksEnabled) {
      throw new ServiceUnavailableException({
        code: "OTA_WEBHOOKS_DISABLED",
        message: `Webhooks are not enabled for ${platform}.`,
      });
    }
    return adapter;
  }

  private async handleEvent(
    platform: OtaPlatform,
    event: OtaWebhookEvent,
    req: OtaWebhookRequestContext,
  ): Promise<OtaWebhookEventResult> {
    const claim = await this.repo.claimEvent(platform, event.eventId, event.type);
    if (claim.status === "duplicate") {
      return { eventId: event.eventId, status: "duplicate" };
    }
    if (claim.status === "in_progress") {
      // Not acknowledged: if the holder fails, this delivery's retry must still process it.
      throw new ConflictException({
        code: "OTA_EVENT_IN_PROGRESS",
        message: `Event ${event.eventId} is being processed; retry later.`,
      });
    }

    let outcome: EventOutcome;
    let channel: OtaWebhookChannel | null = null;
    try {
      channel = await this.repo.findChannelByExternalId(platform, event.externalListingId);
      outcome = channel
        ? await this.apply(platform, event, channel)
        : { status: "IGNORED", message: "Unknown listing" };
      await this.repo.finishEvent(claim.id, {
        status: outcome.status,
        error: outcome.message ?? null,
        organizationId: channel?.organization_id ?? null,
        bookingId: outcome.bookingId ?? null,
      });
    } catch (err: unknown) {
      // Unexpected (DB down, bug): release the claim so the channel's retry of this 500
      // re-processes the event (a crash before this point is re-claimed after 5 minutes).
      this.logger.error(`${platform} webhook event ${event.eventId} failed: ${errorMessage(err)}`);
      await this.repo
        .releaseEvent(claim.id)
        .catch((e: unknown) =>
          this.logger.error(`Could not release the event: ${errorMessage(e)}`),
        );
      throw err;
    }

    if (channel && outcome.audit) {
      await this.audit(platform, event, channel, outcome.audit, req);
    }
    return {
      eventId: event.eventId,
      status: RESULT_STATUS[outcome.status],
      ...(outcome.bookingId ? { bookingId: outcome.bookingId } : {}),
      ...(outcome.message ? { message: outcome.message } : {}),
    };
  }

  private async apply(
    platform: OtaPlatform,
    event: OtaWebhookEvent,
    channel: OtaWebhookChannel,
  ): Promise<EventOutcome> {
    const organizationId = channel.organization_id;
    switch (event.type) {
      case "booking.upsert": {
        const imported = await this.bookings.importFromChannel({
          ...event.booking,
          organizationId,
          propertyId: channel.listing.property_id,
          listingId: channel.listing_id,
          source: platform,
        });
        if (imported.result === "ignored") {
          return { status: "IGNORED", message: imported.message };
        }
        if (imported.result === "overlap" || imported.result === "invalid") {
          // R2: an overbooking is not stored; it shows on /manager/ota as the channel's lastError
          // (state unchanged).
          await this.writeChannel(channel, { lastError: imported.message });
          return {
            status: "FAILED",
            message: imported.message,
            audit: {
              entity: "Booking",
              entityId: imported.result === "overlap" ? imported.conflictingBookingId : null,
              result: imported.result,
            },
          };
        }
        await this.writeChannel(channel, { lastSyncAt: new Date() });
        return {
          status: "PROCESSED",
          bookingId: imported.booking.id,
          audit: { entity: "Booking", entityId: imported.booking.id, result: imported.result },
        };
      }
      case "booking.cancel": {
        const cancelled = await this.bookings.cancelFromChannel({
          organizationId,
          source: platform,
          externalRef: event.externalRef,
          reason: event.reason,
        });
        if (cancelled.result === "ignored") {
          return { status: "IGNORED", message: cancelled.message };
        }
        await this.writeChannel(channel, { lastSyncAt: new Date() });
        return {
          status: "PROCESSED",
          bookingId: cancelled.booking.id,
          audit: { entity: "Booking", entityId: cancelled.booking.id, result: "cancelled" },
        };
      }
      case "channel.status": {
        const update: OtaChannelUpdate =
          event.state === OtaSyncState.SYNCED
            ? { state: OtaSyncState.SYNCED, lastSyncAt: new Date(), lastError: null }
            : {
                state: OtaSyncState.FAILED,
                lastError: event.message ?? `${platform} reported an error`,
              };
        await this.writeChannel(channel, update);
        return {
          status: "PROCESSED",
          audit: { entity: "OtaSync", entityId: channel.id, result: event.state },
        };
      }
    }
  }

  /** Channel write + `ota:sync-state` to the org (skipped when the row vanished meanwhile). */
  private async writeChannel(channel: OtaWebhookChannel, data: OtaChannelUpdate): Promise<void> {
    const row = await this.channels.updateChannel(channel.id, channel.organization_id, data);
    if (row) this.realtime.emitOtaSyncState(channel.organization_id, row);
  }

  /** One audit row per processed / failed event. Guest name and email are never written. */
  private async audit(
    platform: OtaPlatform,
    event: OtaWebhookEvent,
    channel: OtaWebhookChannel,
    audit: NonNullable<EventOutcome["audit"]>,
    req: OtaWebhookRequestContext,
  ): Promise<void> {
    try {
      await this.repo.writeAudit({
        organizationId: channel.organization_id,
        action: OTA_WEBHOOK_AUDIT_ACTIONS[event.type],
        entity: audit.entity,
        entityId: audit.entityId,
        after: { platform, eventId: event.eventId, result: audit.result },
        ipAddress: req.ip,
        userAgent: req.userAgent,
      });
    } catch (err: unknown) {
      // Same policy as AuditInterceptor: a failed audit write never fails the event.
      this.logger.error(`Audit write failed for ${platform} event ${event.eventId}`, err);
    }
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "OTA webhook event failed";
}

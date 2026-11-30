import { Injectable } from "@nestjs/common";
import { OtaPlatform, OtaWebhookEventStatus, Prisma } from "@prisma/client";
import { isUniqueViolation } from "../../prisma/prisma-errors";
import { PrismaService } from "../../prisma/prisma.service";

/** A `PROCESSING` event older than this is taken to be abandoned (crash / 500) and re-claimed. */
export const OTA_WEBHOOK_RECLAIM_AFTER_MS = 5 * 60 * 1000;

export type OtaWebhookClaim =
  | { status: "claimed"; id: string }
  /** Already finished (PROCESSED / IGNORED / FAILED): acknowledge, never re-run. */
  | { status: "duplicate" }
  /** Another request is processing it right now: the caller must not acknowledge it. */
  | { status: "in_progress" };

/** The channel a webhook names by its external listing id. */
export interface OtaWebhookChannel {
  id: string;
  organization_id: string;
  listing_id: string;
  listing: { property_id: string };
}

export interface OtaWebhookAuditEntry {
  organizationId: string;
  action: string;
  entity: "Booking" | "OtaSync";
  entityId: string | null;
  after: Prisma.InputJsonObject;
  ipAddress: string | null;
  userAgent: string | null;
}

/**
 * Persistence of the OTA webhook receiver. A webhook has no tenant context (public route), so
 * every query uses the base client; the organization comes from the resolved channel and is
 * written explicitly.
 */
@Injectable()
export class OtaWebhooksRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Inserts the `(platform, eventId)` dedupe row. On a unique violation the event was seen: a
   * finished row is a `duplicate`; a `PROCESSING` row older than 5 minutes (its process died
   * before it could release the claim) is re-claimed atomically by moving its `receivedAt`
   * forward; a younger `PROCESSING` row is `in_progress` (another request holds it).
   */
  async claimEvent(
    platform: OtaPlatform,
    eventId: string,
    type: string,
    now: Date = new Date(),
  ): Promise<OtaWebhookClaim> {
    try {
      const row = await this.prisma.otaWebhookEvent.create({
        data: { platform, eventId, type, receivedAt: now },
        select: { id: true },
      });
      return { status: "claimed", id: row.id };
    } catch (err: unknown) {
      if (!isUniqueViolation(err)) throw err;
    }
    const { count } = await this.prisma.otaWebhookEvent.updateMany({
      where: {
        platform,
        eventId,
        status: OtaWebhookEventStatus.PROCESSING,
        receivedAt: { lt: new Date(now.getTime() - OTA_WEBHOOK_RECLAIM_AFTER_MS) },
      },
      data: { receivedAt: now, error: null },
    });
    const row = await this.prisma.otaWebhookEvent.findUnique({
      where: { platform_eventId: { platform, eventId } },
      select: { id: true, status: true },
    });
    if (count > 0 && row) return { status: "claimed", id: row.id };
    // No row any more: a failed attempt released it between our insert and this read.
    if (!row || row.status === OtaWebhookEventStatus.PROCESSING) return { status: "in_progress" };
    return { status: "duplicate" };
  }

  /** Records the outcome of a claimed event. */
  async finishEvent(
    id: string,
    outcome: {
      status: Exclude<OtaWebhookEventStatus, "PROCESSING">;
      error?: string | null;
      organizationId?: string | null;
      bookingId?: string | null;
    },
  ): Promise<void> {
    await this.prisma.otaWebhookEvent.update({
      where: { id },
      data: {
        status: outcome.status,
        error: outcome.error ?? null,
        organization_id: outcome.organizationId ?? null,
        bookingId: outcome.bookingId ?? null,
        processedAt: new Date(),
      },
    });
  }

  /**
   * An unexpected failure: drop the still-`PROCESSING` claim so the channel's retry (answered 500)
   * processes the event again instead of being deduped.
   */
  async releaseEvent(id: string): Promise<void> {
    await this.prisma.otaWebhookEvent.deleteMany({
      where: { id, status: OtaWebhookEventStatus.PROCESSING },
    });
  }

  /** The channel with that channel-side listing id (unique `(platform, externalId)`). */
  findChannelByExternalId(
    platform: OtaPlatform,
    externalId: string,
  ): Promise<OtaWebhookChannel | null> {
    return this.prisma.otaSync.findUnique({
      where: { platform_externalId: { platform, externalId } },
      select: {
        id: true,
        organization_id: true,
        listing_id: true,
        listing: { select: { property_id: true } },
      },
    });
  }

  /** Explicit audit row: `AuditInterceptor` cannot attribute a public route to an organization. */
  async writeAudit(entry: OtaWebhookAuditEntry): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        organization_id: entry.organizationId,
        actor_id: null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        after: entry.after,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
      },
    });
  }
}

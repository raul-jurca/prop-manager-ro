import { Injectable } from "@nestjs/common";
import { OtaPlatform, OtaSync, OtaSyncState, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { OtaListingSnapshot } from "./adapters/ota-channel-adapter";
import { OTA_LAST_ERROR_MAX } from "./ota.constants";

/** An OtaSync row joined with the minimal listing fields needed for grouping. */
export type OtaChannelRow = Prisma.OtaSyncGetPayload<{
  include: { listing: { select: { id: true; title: true } } };
}>;

/** Channel fields the worker and the webhook receiver write. */
export interface OtaChannelUpdate {
  state?: OtaSyncState;
  lastSyncAt?: Date | null;
  lastError?: string | null;
  externalId?: string | null;
}

@Injectable()
export class OtaRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** All channels for the current tenant, with listing title, ordered for stable grouping. */
  listForOrg(): Promise<OtaChannelRow[]> {
    return this.prisma.tenant.otaSync.findMany({
      include: { listing: { select: { id: true, title: true } } },
      orderBy: [{ listing_id: "asc" }, { platform: "asc" }],
    });
  }

  findChannel(listingId: string, platform: OtaPlatform): Promise<OtaSync | null> {
    return this.prisma.tenant.otaSync.findFirst({
      where: { listing_id: listingId, platform },
    });
  }

  /** Confirms the listing exists in the caller's tenant (tenant extension injects organization_id). */
  findListing(listingId: string): Promise<{ id: string } | null> {
    return this.prisma.tenant.listing.findFirst({
      where: { id: listingId },
      select: { id: true },
    });
  }

  /**
   * Create the channel or reset an existing one to PENDING. organization_id is written explicitly:
   * under a SYSTEM_ADMINISTRATOR bypass context the tenant extension injects nothing.
   */
  async upsertPending(
    listingId: string,
    platform: OtaPlatform,
    organizationId: string,
  ): Promise<OtaSync> {
    const existing = await this.findChannel(listingId, platform);
    if (existing) {
      await this.prisma.tenant.otaSync.updateMany({
        where: { id: existing.id },
        data: { state: OtaSyncState.PENDING, lastError: null },
      });
      return { ...existing, state: OtaSyncState.PENDING, lastError: null };
    }
    const data: Prisma.OtaSyncUncheckedCreateInput = {
      organization_id: organizationId,
      listing_id: listingId,
      platform,
      state: OtaSyncState.PENDING,
    };
    return this.prisma.tenant.otaSync.create({ data });
  }

  async deleteChannel(listingId: string, platform: OtaPlatform): Promise<number> {
    const { count } = await this.prisma.tenant.otaSync.deleteMany({
      where: { listing_id: listingId, platform },
    });
    return count;
  }

  /**
   * Worker-only state write. The BullMQ worker has NO request/ALS tenant context,
   * so it uses the base client with an explicit organization_id filter for isolation.
   */
  setState(
    otaSyncId: string,
    organizationId: string,
    state: OtaSyncState,
    extra: Omit<OtaChannelUpdate, "state"> = {},
  ): Promise<OtaSync | null> {
    return this.updateChannel(otaSyncId, organizationId, { state, ...extra });
  }

  /**
   * Worker / webhook write of any channel fields (e.g. only `lastError`, state unchanged).
   * Base client + explicit organization_id, like `setState`; `lastError` is cut to
   * OTA_LAST_ERROR_MAX here, so no caller has to. Returns the row read back, or null when gone.
   */
  async updateChannel(
    otaSyncId: string,
    organizationId: string,
    data: OtaChannelUpdate,
  ): Promise<OtaSync | null> {
    await this.prisma.otaSync.updateMany({
      where: { id: otaSyncId, organization_id: organizationId },
      data: data.lastError
        ? { ...data, lastError: data.lastError.slice(0, OTA_LAST_ERROR_MAX) }
        : data,
    });
    return this.prisma.otaSync.findFirst({
      where: { id: otaSyncId, organization_id: organizationId },
    });
  }

  /**
   * Worker-only: what an adapter needs to push the listing. Base client + explicit
   * organization_id (no tenant context in the worker). Null when the listing is gone.
   */
  async findListingSnapshot(
    listingId: string,
    organizationId: string,
  ): Promise<OtaListingSnapshot | null> {
    const row = await this.prisma.listing.findFirst({
      where: { id: listingId, organization_id: organizationId },
      select: {
        id: true,
        organization_id: true,
        title: true,
        description: true,
        property: { select: { name: true, city: true } },
        pricing: { select: { defaultPrice: true, currency: true } },
        photos: { select: { url: true }, orderBy: [{ position: "asc" }, { created_at: "asc" }] },
        amenities: { select: { key: true }, orderBy: { key: "asc" } },
      },
    });
    if (!row) return null;
    return {
      listingId: row.id,
      organizationId: row.organization_id,
      title: row.title,
      description: row.description.trim() || null,
      propertyName: row.property.name,
      city: row.property.city || null,
      basePrice: row.pricing?.defaultPrice ?? null,
      currency: row.pricing?.currency ?? "RON",
      photoUrls: row.photos.map((p) => p.url),
      amenities: row.amenities.map((a) => a.key),
    };
  }
}

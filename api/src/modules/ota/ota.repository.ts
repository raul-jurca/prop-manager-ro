import { Injectable } from "@nestjs/common";
import { OtaPlatform, OtaSync, OtaSyncState, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

/** An OtaSync row joined with the minimal listing fields needed for grouping. */
export type OtaChannelRow = Prisma.OtaSyncGetPayload<{
  include: { listing: { select: { id: true; title: true } } };
}>;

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
  async setState(
    otaSyncId: string,
    organizationId: string,
    state: OtaSyncState,
    extra: { lastSyncAt?: Date | null; lastError?: string | null; externalId?: string | null } = {},
  ): Promise<OtaSync | null> {
    await this.prisma.otaSync.updateMany({
      where: { id: otaSyncId, organization_id: organizationId },
      data: { state, ...extra },
    });
    return this.prisma.otaSync.findUnique({ where: { id: otaSyncId } });
  }
}

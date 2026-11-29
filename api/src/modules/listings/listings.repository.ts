import { Injectable } from "@nestjs/common";
import { ListingStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { UpdateListingDto } from "./dto/update-listing.dto";

const DETAIL_INCLUDE = {
  photos: { orderBy: { position: "asc" } },
  documents: true,
  amenities: true,
  pricing: true,
  calendarBlocks: { orderBy: { startDate: "asc" } },
  property: { select: { owner_id: true } },
  assignedAgent: { select: { firstName: true, lastName: true } },
} satisfies Prisma.ListingInclude;

const CHECKLIST_INCLUDE = {
  photos: { select: { id: true } },
  amenities: { select: { key: true } },
  documents: { select: { kind: true } },
  pricing: true,
} satisfies Prisma.ListingInclude;

const LIST_INCLUDE = {
  assignedAgent: { select: { firstName: true, lastName: true } },
  property: { select: { owner: { select: { firstName: true, lastName: true } } } },
} satisfies Prisma.ListingInclude;

export type ListingListRow = Prisma.ListingGetPayload<{ include: typeof LIST_INCLUDE }>;
export type ListingDetailRow = Prisma.ListingGetPayload<{ include: typeof DETAIL_INCLUDE }>;
export type ListingChecklistRow = Prisma.ListingGetPayload<{ include: typeof CHECKLIST_INCLUDE }>;

export interface ApplyTransitionInput {
  id: string;
  organizationId: string;
  fromStatus: ListingStatus;
  toStatus: ListingStatus;
  actorId: string;
  reason?: string;
  returnReason?: string | null;
  suspendReason?: string | null;
  before: unknown;
  after: unknown;
}

@Injectable()
export class ListingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(ownerId?: string): Promise<ListingListRow[]> {
    return this.prisma.tenant.listing.findMany({
      where: ownerId ? { property: { owner_id: ownerId } } : {},
      orderBy: { updated_at: "desc" },
      include: LIST_INCLUDE,
    });
  }

  findFlatById(id: string): Promise<Prisma.ListingGetPayload<Record<string, never>> | null> {
    return this.prisma.tenant.listing.findFirst({ where: { id } });
  }

  findDetailById(id: string): Promise<ListingDetailRow | null> {
    return this.prisma.tenant.listing.findFirst({ where: { id }, include: DETAIL_INCLUDE });
  }

  findForChecklist(id: string): Promise<ListingChecklistRow | null> {
    return this.prisma.tenant.listing.findFirst({ where: { id }, include: CHECKLIST_INCLUDE });
  }

  /** Deletes one photo of the listing (tenant client); its `r2Key`, or null when not found. */
  async deletePhoto(listingId: string, photoId: string): Promise<string | null> {
    const photo = await this.prisma.tenant.listingPhoto.findFirst({
      where: { id: photoId, listing_id: listingId },
      select: { r2Key: true },
    });
    if (!photo) {
      return null;
    }
    const { count } = await this.prisma.tenant.listingPhoto.deleteMany({
      where: { id: photoId, listing_id: listingId },
    });
    return count > 0 ? photo.r2Key : null;
  }

  create(
    data: Omit<Prisma.ListingUncheckedCreateInput, "organization_id">,
  ): Promise<Prisma.ListingGetPayload<Record<string, never>>> {
    // organization_id is injected by the tenant extension on create.
    return this.prisma.tenant.listing.create({ data: data as Prisma.ListingUncheckedCreateInput });
  }

  /**
   * Ownership MUST be verified by the caller via findFlatById (tenant client) first.
   * Uses the base client so nested relation writes are permitted; org isolation is
   * already guaranteed by the preceding tenant-scoped read.
   */
  updateContent(
    id: string,
    organizationId: string,
    dto: UpdateListingDto,
  ): Promise<Prisma.ListingGetPayload<Record<string, never>>> {
    const data: Prisma.ListingUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.ota_platforms !== undefined) data.otaPlatforms = { set: dto.ota_platforms };
    if (dto.houseRules !== undefined) data.houseRules = dto.houseRules;
    if (dto.defaultAvailability !== undefined) data.defaultAvailability = dto.defaultAvailability;
    if (dto.checkinInfo !== undefined) data.checkinInfo = dto.checkinInfo;
    if (dto.checkinDays !== undefined) data.checkinDays = { set: dto.checkinDays };

    if (dto.amenities !== undefined) {
      data.amenities = {
        deleteMany: {},
        create: dto.amenities.map((key) => ({ key, organization_id: organizationId })),
      };
    }

    if (dto.pricing !== undefined) {
      const p = dto.pricing;
      const values = {
        minPrice: p.minPrice,
        defaultPrice: p.defaultPrice,
        cleaningFee: p.cleaningFee,
        cityTax: p.cityTax,
        weekendUplift: p.weekendUplift ?? 0,
        currency: p.currency ?? "RON",
      };
      data.pricing = {
        upsert: {
          create: { organization_id: organizationId, ...values },
          update: values,
        },
      };
    }

    if (dto.calendarBlocks !== undefined) {
      data.calendarBlocks = {
        deleteMany: {},
        create: dto.calendarBlocks.map((b) => ({
          organization_id: organizationId,
          startDate: new Date(b.startDate),
          endDate: new Date(b.endDate),
          reason: b.reason ?? null,
        })),
      };
    }

    return this.prisma.listing.update({ where: { id }, data });
  }

  applyTransition(
    input: ApplyTransitionInput,
  ): Promise<Prisma.ListingGetPayload<Record<string, never>>> {
    return this.prisma.$transaction(async (tx) => {
      const updateData: Prisma.ListingUpdateInput = { status: input.toStatus };
      if (input.returnReason !== undefined) updateData.returnReason = input.returnReason;
      if (input.suspendReason !== undefined) updateData.suspendReason = input.suspendReason;

      const updated = await tx.listing.update({ where: { id: input.id }, data: updateData });

      await tx.listingStatusTransition.create({
        data: {
          organization_id: input.organizationId,
          listing_id: input.id,
          fromStatus: input.fromStatus,
          toStatus: input.toStatus,
          actor_id: input.actorId,
          reason: input.reason ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          organization_id: input.organizationId,
          actor_id: input.actorId,
          action: "listing.transition",
          entity: "Listing",
          entityId: input.id,
          before: input.before as Prisma.InputJsonValue,
          after: input.after as Prisma.InputJsonValue,
        },
      });

      return updated;
    });
  }
}

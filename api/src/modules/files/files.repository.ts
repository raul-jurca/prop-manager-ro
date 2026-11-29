import { Injectable } from "@nestjs/common";
import { DocumentKind } from "@prisma/client";
import { lockTenantListing } from "../../prisma/lock-tenant-property";
import { PrismaService } from "../../prisma/prisma.service";
import { EditableListing } from "../listings/listing-edit-policy";

export const MAX_PHOTOS_PER_LISTING = 50;

export interface CreateListingPhotoInput {
  organizationId: string;
  listingId: string;
  r2Key: string;
  url: string;
  caption: string | null;
  width: number | null;
  height: number | null;
}

/** `url` = the stored URL (the existing row's on an idempotent repeat commit). */
export type CreatePhotoResult =
  { kind: "ok"; url: string } | { kind: "not_found" } | { kind: "limit" };

export interface UpsertListingDocumentInput {
  organizationId: string;
  listingId: string;
  kind: DocumentKind;
  r2Key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export type UpsertDocumentResult =
  { kind: "ok"; previousKey: string | null } | { kind: "not_found" };

export type BrandingImageField = "logoUrl" | "loginImageUrl";

export interface DocumentForDownload {
  id: string;
  ownerId: string;
}

export interface AvatarTarget {
  id: string;
  organization_id: string | null;
  avatarUrl: string | null;
}

/**
 * Row writes that depend on the listing (photo limit / position, the per-kind document) run in a
 * `$transaction` on the base client — the tenant extension does not reach `tx` — after locking the
 * listing row (`lockTenantListing`), so concurrent commits serialise.
 */
@Injectable()
export class FilesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Tenant-scoped: null if the listing is not in the caller's org. What the edit policy needs. */
  findListingForEdit(id: string): Promise<EditableListing | null> {
    return this.prisma.tenant.listing.findFirst({
      where: { id },
      select: { status: true, assigned_agent_id: true },
    });
  }

  /**
   * Idempotent on `r2Key`: a second commit of the same key returns the existing row. Otherwise
   * enforces `MAX_PHOTOS_PER_LISTING` and appends at `max(position) + 1`.
   */
  createListingPhotoAtEnd(input: CreateListingPhotoInput): Promise<CreatePhotoResult> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockTenantListing(tx, input.organizationId, input.listingId))) {
        return { kind: "not_found" };
      }
      const scope = { organization_id: input.organizationId, listing_id: input.listingId };
      const existing = await tx.listingPhoto.findFirst({
        where: { ...scope, r2Key: input.r2Key },
        select: { url: true },
      });
      if (existing) {
        return { kind: "ok", url: existing.url };
      }
      const { _count, _max } = await tx.listingPhoto.aggregate({
        where: scope,
        _count: true,
        _max: { position: true },
      });
      if (_count >= MAX_PHOTOS_PER_LISTING) {
        return { kind: "limit" };
      }
      await tx.listingPhoto.create({
        data: {
          ...scope,
          r2Key: input.r2Key,
          url: input.url,
          caption: input.caption,
          width: input.width,
          height: input.height,
          position: (_max.position ?? -1) + 1,
        },
      });
      return { kind: "ok", url: input.url };
    });
  }

  /** Replace-or-create the single document of a kind (`@@unique([listing_id, kind])`). */
  upsertListingDocument(input: UpsertListingDocumentInput): Promise<UpsertDocumentResult> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockTenantListing(tx, input.organizationId, input.listingId))) {
        return { kind: "not_found" };
      }
      const file = {
        r2Key: input.r2Key,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
      };
      const scope = {
        organization_id: input.organizationId,
        listing_id: input.listingId,
        kind: input.kind,
      };
      const existing = await tx.listingDocument.findFirst({
        where: scope,
        select: { id: true, r2Key: true },
      });
      if (existing) {
        await tx.listingDocument.update({ where: { id: existing.id }, data: file });
        return { kind: "ok", previousKey: existing.r2Key };
      }
      await tx.listingDocument.create({ data: { ...scope, ...file } });
      return { kind: "ok", previousKey: null };
    });
  }

  /**
   * Sets the org's logo / login image URL (tenant client). Returns the previous URL, or
   * `undefined` when the org has no branding row.
   */
  /** The org's current logo / login image URL; `undefined` when it has no branding row. */
  async findBrandingImage(
    organizationId: string,
    field: BrandingImageField,
  ): Promise<string | null | undefined> {
    const row = await this.prisma.tenant.tenantBranding.findFirst({
      where: { organization_id: organizationId },
      select: { logoUrl: true, loginImageUrl: true },
    });
    return row ? row[field] : undefined;
  }

  /**
   * Sets the org's logo / login image URL and returns the URL it replaced (`undefined` when the
   * org has no branding row). Read and write run in one transaction on the row locked
   * `FOR UPDATE`, so concurrent commits each get the URL they really replaced.
   */
  updateBrandingImage(
    organizationId: string,
    field: BrandingImageField,
    url: string,
  ): Promise<{ previousUrl: string | null } | undefined> {
    return this.prisma.$transaction(async (tx) => {
      const [current] = await tx.$queryRaw<{ logoUrl: string | null; loginImageUrl: string }[]>`
        SELECT "logoUrl", "loginImageUrl" FROM "TenantBranding"
        WHERE organization_id = ${organizationId}
        FOR UPDATE`;
      if (!current) {
        return undefined;
      }
      const data = field === "logoUrl" ? { logoUrl: url } : { loginImageUrl: url };
      await tx.tenantBranding.update({ where: { organization_id: organizationId }, data });
      return { previousUrl: current[field] };
    });
  }

  /** User is a platform model (not tenant-scoped); who may change it is checked in the service. */
  findAvatarTarget(id: string): Promise<AvatarTarget | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, organization_id: true, avatarUrl: true },
    });
  }

  /**
   * Sets the user's avatar URL and returns the URL it replaced, read on the row locked
   * `FOR UPDATE` in the same transaction (concurrent commits never see a stale previous URL).
   */
  updateUserAvatar(id: string, avatarUrl: string): Promise<{ previousUrl: string | null }> {
    return this.prisma.$transaction(async (tx) => {
      const [current] = await tx.$queryRaw<{ avatarUrl: string | null }[]>`
        SELECT "avatarUrl" FROM "User" WHERE id = ${id} FOR UPDATE`;
      await tx.user.update({ where: { id }, data: { avatarUrl }, select: { id: true } });
      return { previousUrl: current?.avatarUrl ?? null };
    });
  }

  /** URL of the photo already committed with this key on the listing (tenant client), if any. */
  async findPhotoUrlByKey(listingId: string, key: string): Promise<string | null> {
    const photo = await this.prisma.tenant.listingPhoto.findFirst({
      where: { listing_id: listingId, r2Key: key },
      select: { url: true },
    });
    return photo?.url ?? null;
  }

  /** Tenant-scoped lookup of a committed document by its object key, with its property owner. */
  async findDocumentByKey(key: string): Promise<DocumentForDownload | null> {
    const doc = await this.prisma.tenant.listingDocument.findFirst({
      where: { r2Key: key },
      select: { id: true, listing: { select: { property: { select: { owner_id: true } } } } },
    });
    return doc ? { id: doc.id, ownerId: doc.listing.property.owner_id } : null;
  }
}

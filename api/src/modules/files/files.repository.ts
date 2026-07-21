import { Injectable } from "@nestjs/common";
import { DocumentKind, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export interface CreateListingPhotoInput {
  listing_id: string;
  r2Key: string;
  url: string;
  caption: string | null;
  position: number;
  width: number | null;
  height: number | null;
}

export interface UpsertListingDocumentInput {
  listing_id: string;
  kind: DocumentKind;
  r2Key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

@Injectable()
export class FilesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Tenant-scoped existence check: returns null if the listing is not in the caller's org. */
  findListing(id: string): Promise<{ id: string } | null> {
    return this.prisma.tenant.listing.findFirst({ where: { id }, select: { id: true } });
  }

  countListingPhotos(listingId: string): Promise<number> {
    return this.prisma.tenant.listingPhoto.count({ where: { listing_id: listingId } });
  }

  createListingPhoto(input: CreateListingPhotoInput): Promise<{ id: string }> {
    // organization_id is injected by the tenant extension at runtime; Prisma's
    // generated create input still lists it as required, so type the data without
    // it and assert the full input type.
    const data: Omit<Prisma.ListingPhotoUncheckedCreateInput, "organization_id"> = {
      listing_id: input.listing_id,
      r2Key: input.r2Key,
      url: input.url,
      caption: input.caption,
      position: input.position,
      width: input.width,
      height: input.height,
    };
    return this.prisma.tenant.listingPhoto.create({
      data: data as Prisma.ListingPhotoUncheckedCreateInput,
      select: { id: true },
    });
  }

  /** Replace-or-create the single document of a given kind (schema @@unique([listing_id, kind])). */
  async upsertListingDocument(input: UpsertListingDocumentInput): Promise<string> {
    const existing = await this.prisma.tenant.listingDocument.findFirst({
      where: { listing_id: input.listing_id, kind: input.kind },
      select: { id: true },
    });
    if (existing) {
      await this.prisma.tenant.listingDocument.updateMany({
        where: { id: existing.id },
        data: {
          r2Key: input.r2Key,
          fileName: input.fileName,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
        },
      });
      return existing.id;
    }
    const createData: Omit<Prisma.ListingDocumentUncheckedCreateInput, "organization_id"> = {
      listing_id: input.listing_id,
      kind: input.kind,
      r2Key: input.r2Key,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
    };
    const created = await this.prisma.tenant.listingDocument.create({
      data: createData as Prisma.ListingDocumentUncheckedCreateInput,
      select: { id: true },
    });
    return created.id;
  }

  updateBrandingLogo(organizationId: string, logoUrl: string): Promise<{ count: number }> {
    return this.prisma.tenant.tenantBranding.updateMany({
      where: { organization_id: organizationId },
      data: { logoUrl },
    });
  }

  /** User is a platform model (not tenant-scoped); ownership is checked in the service. */
  findUser(id: string): Promise<{ id: string; organization_id: string | null } | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, organization_id: true },
    });
  }

  updateUserAvatar(id: string, avatarUrl: string): Promise<{ id: string }> {
    return this.prisma.user.update({
      where: { id },
      data: { avatarUrl },
      select: { id: true },
    });
  }
}

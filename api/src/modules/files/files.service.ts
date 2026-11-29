import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DocumentKind, Role } from "@prisma/client";
import { requireOrganizationId } from "../../common/decorators/organization-id.decorator";
import { withAuditId } from "../../common/interceptors/audit.interceptor";
import { NO_ORG_SEGMENT, StorageService } from "../../common/services/storage.service";
import { AccessTokenPayload } from "../auth/auth.types";
import { assertCanEditListing } from "../listings/listing-edit-policy";
import { isKeyOf, KeyOwner, MIME_EXT } from "./file-keys";
import {
  AvatarTarget,
  BrandingImageField,
  FilesRepository,
  MAX_PHOTOS_PER_LISTING,
} from "./files.repository";
import { CommitDto } from "./dto/commit.dto";
import { PresignDownloadDto } from "./dto/presign-download.dto";
import { PresignUploadDto, UploadKind } from "./dto/presign-upload.dto";

const MB = 1024 * 1024;

interface UploadRule {
  mimeTypes: readonly string[];
  maxBytes: number;
  public: boolean;
}

/** api/CLAUDE.md §7 upload contract, verbatim. */
export const UPLOAD_RULES: Record<UploadKind, UploadRule> = {
  photo: { mimeTypes: ["image/jpeg", "image/png", "image/webp"], maxBytes: 10 * MB, public: true },
  document: {
    mimeTypes: ["application/pdf", "image/jpeg", "image/png"],
    maxBytes: 20 * MB,
    public: false,
  },
  logo: {
    mimeTypes: ["image/svg+xml", "image/png", "image/webp"],
    maxBytes: 2 * MB,
    public: true,
  },
  "login-image": {
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
    maxBytes: 5 * MB,
    public: true,
  },
  avatar: { mimeTypes: ["image/jpeg", "image/png", "image/webp"], maxBytes: 2 * MB, public: true },
};

const DOCUMENT_KINDS = new Set<string>(Object.values(DocumentKind));

type BrandingKind = "logo" | "login-image";

/** Branding commit entity → upload kind + the `TenantBranding` column it sets. */
const BRANDING_ENTITIES: Record<
  "branding-logo" | "branding-login-image",
  { kind: BrandingKind; field: BrandingImageField }
> = {
  "branding-logo": { kind: "logo", field: "logoUrl" },
  "branding-login-image": { kind: "login-image", field: "loginImageUrl" },
};

export interface CommitResponse {
  key: string;
  url: string;
}

interface FieldError {
  field: string;
  message: string;
}

export interface PresignUploadResponse {
  key: string;
  url: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresAt: string;
  publicUrl?: string;
}

export interface PresignDownloadResponse {
  url: string;
  expiresAt: string;
}

function validationError(message: string, errors: FieldError[]): BadRequestException {
  return new BadRequestException({ code: "VALIDATION_ERROR", message, errors });
}

function notFound(message: string, code = "NOT_FOUND"): NotFoundException {
  return new NotFoundException({ code, message });
}

function assertBrandingAdmin(user: AccessTokenPayload): void {
  if (user.role !== Role.ORG_ADMIN && user.role !== Role.SYSTEM_ADMINISTRATOR) {
    throw new ForbiddenException({
      code: "FORBIDDEN",
      message: "Only an organization admin can change the branding images.",
    });
  }
}

/** The key must be one the API issued for exactly this owner (400 field `key` otherwise). */
function assertKeyOf(key: string, owner: KeyOwner): void {
  if (!isKeyOf(key, owner)) {
    throw validationError("The key does not belong to this entity.", [
      { field: "key", message: `Not a ${owner.kind} key issued for this ${owner.kind} target.` },
    ]);
  }
}

/** `Content-Type` without parameters, lower-cased (`image/PNG; charset=x` → `image/png`). */
function baseMime(contentType: string | null): string | null {
  return contentType?.split(";")[0].trim().toLowerCase() || null;
}

function intOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

/**
 * Presign → browser PUT → commit (api/CLAUDE.md §3 FILES, §7). Authorization is per kind /
 * entity here rather than via `@CheckAbilities` (the subject depends on the body):
 * photo / document = the listing edit policy; logo / login image = ORG_ADMIN or sysadmin;
 * avatar = self, ORG_ADMIN of the same org, or sysadmin. Commit only accepts a key issued for
 * that entity and an object that really exists with an allowed type and size.
 */
@Injectable()
export class FilesService {
  constructor(
    private readonly storage: StorageService,
    private readonly repo: FilesRepository,
  ) {}

  /** `organizationId` is null only for a sysadmin without `?organizationId=` (avatars only). */
  async presignUpload(
    user: AccessTokenPayload,
    organizationId: string | null,
    dto: PresignUploadDto,
  ): Promise<PresignUploadResponse> {
    this.storage.assertConfigured();
    const rule = UPLOAD_RULES[dto.kind];
    const errors: FieldError[] = [];

    if (!rule.mimeTypes.includes(dto.mimeType)) {
      errors.push({
        field: "mimeType",
        message: `Unsupported MIME type for ${dto.kind}. Allowed: ${rule.mimeTypes.join(", ")}.`,
      });
    }
    if (dto.sizeBytes > rule.maxBytes) {
      errors.push({
        field: "sizeBytes",
        message: `File exceeds the ${rule.maxBytes}-byte limit for ${dto.kind}.`,
      });
    }
    if ((dto.kind === "photo" || dto.kind === "document") && !dto.listingId) {
      errors.push({
        field: "listingId",
        message: `listingId is required for ${dto.kind} uploads.`,
      });
    }
    if (dto.kind === "document" && !dto.documentKind) {
      errors.push({
        field: "documentKind",
        message: "documentKind is required for document uploads.",
      });
    }
    if (errors.length > 0) {
      throw validationError("Upload request failed validation.", errors);
    }

    const { keyOrg, entityId } = await this.authorizeUpload(user, organizationId, dto);
    const key = this.storage.buildKey({
      organizationId: keyOrg,
      kind: dto.kind,
      ext: MIME_EXT[dto.mimeType],
      listingId: dto.listingId,
      documentKind: dto.documentKind,
      entityId,
    });

    const presigned = await this.storage.presignUpload({
      key,
      mimeType: dto.mimeType,
      sizeBytes: dto.sizeBytes,
      public: rule.public,
    });

    return {
      key,
      url: presigned.url,
      method: presigned.method,
      headers: presigned.headers,
      expiresAt: presigned.expiresAt,
      ...(rule.public ? { publicUrl: this.storage.publicUrl(key) } : {}),
    };
  }

  /**
   * Signed GET for a committed listing document. The row (by `r2Key`, tenant-scoped) is the
   * authority: unknown → 404, an OWNER of another property → 404 (`GET /listings/:id`
   * visibility), object missing in storage → 404 `FILE_NOT_FOUND`. The returned object carries
   * the document id (non-enumerable) for the `file.download` audit row.
   */
  async presignDownload(
    user: AccessTokenPayload,
    dto: PresignDownloadDto,
  ): Promise<PresignDownloadResponse> {
    this.storage.assertConfigured();
    const doc = await this.repo.findDocumentByKey(dto.key);
    if (!doc || (user.role === Role.OWNER && doc.ownerId !== user.sub)) {
      throw notFound("Document not found.");
    }
    if (!(await this.storage.headObject(dto.key))) {
      throw notFound("The document file is missing from storage.", "FILE_NOT_FOUND");
    }
    return withAuditId(await this.storage.presignDownload(dto.key), doc.id);
  }

  /** `organizationId` is null only for a sysadmin without `?organizationId=` (avatars only). */
  async commit(
    user: AccessTokenPayload,
    organizationId: string | null,
    dto: CommitDto,
  ): Promise<CommitResponse> {
    this.storage.assertConfigured();
    if (dto.entity === "avatar") {
      return this.commitAvatar(user, dto);
    }
    const org = requireOrganizationId(organizationId);
    switch (dto.entity) {
      case "listing-photo":
        return this.commitListingPhoto(user, org, dto);
      case "listing-document":
        return this.commitListingDocument(user, org, dto);
      default:
        return this.commitBrandingImage(user, org, dto, BRANDING_ENTITIES[dto.entity]);
    }
  }

  /** Who may get an upload URL for this kind; returns the key's org (`null` → `_user`). */
  private async authorizeUpload(
    user: AccessTokenPayload,
    organizationId: string | null,
    dto: PresignUploadDto,
  ): Promise<{ keyOrg: string | null; entityId?: string }> {
    if (dto.kind === "avatar") {
      const target = await this.loadAvatarTarget(dto.entityId ?? user.sub, user);
      return { keyOrg: target.organization_id, entityId: target.id };
    }
    const keyOrg = requireOrganizationId(organizationId);
    if (dto.kind === "photo" || dto.kind === "document") {
      await this.assertCanEditListingById(dto.listingId ?? "", user);
    } else {
      assertBrandingAdmin(user);
    }
    return { keyOrg };
  }

  private async commitListingPhoto(
    user: AccessTokenPayload,
    organizationId: string,
    dto: CommitDto,
  ): Promise<CommitResponse> {
    await this.assertCanEditListingById(dto.entityId, user);
    assertKeyOf(dto.key, { kind: "photo", orgSegment: organizationId, listingId: dto.entityId });
    // A repeat commit of a live key is a no-op: never re-verify (and possibly delete) it.
    const committedUrl = await this.repo.findPhotoUrlByKey(dto.entityId, dto.key);
    if (committedUrl !== null) {
      return { key: dto.key, url: committedUrl };
    }
    await this.verifyObject(dto.key, "photo");

    const meta = dto.meta ?? {};
    const result = await this.repo.createListingPhotoAtEnd({
      organizationId,
      listingId: dto.entityId,
      r2Key: dto.key,
      url: this.storage.publicUrl(dto.key),
      caption: typeof meta.caption === "string" ? meta.caption : null,
      width: intOrNull(meta.width),
      height: intOrNull(meta.height),
    });
    if (result.kind === "not_found") {
      throw notFound("Listing not found.");
    }
    if (result.kind === "limit") {
      throw validationError(`A listing can have at most ${MAX_PHOTOS_PER_LISTING} photos.`, [
        { field: "entityId", message: "Photo limit reached for this listing." },
      ]);
    }
    return { key: dto.key, url: result.url };
  }

  private async commitListingDocument(
    user: AccessTokenPayload,
    organizationId: string,
    dto: CommitDto,
  ): Promise<CommitResponse> {
    const meta = dto.meta ?? {};
    const kind = meta.kind;
    const fileName = meta.fileName;
    if (
      typeof kind !== "string" ||
      !DOCUMENT_KINDS.has(kind) ||
      typeof fileName !== "string" ||
      fileName.trim() === ""
    ) {
      throw validationError("listing-document commit requires meta.kind and meta.fileName.", [
        { field: "meta", message: "Invalid or missing document metadata." },
      ]);
    }
    const documentKind = kind as DocumentKind;
    await this.assertCanEditListingById(dto.entityId, user);
    assertKeyOf(dto.key, {
      kind: "document",
      orgSegment: organizationId,
      listingId: dto.entityId,
      documentKind,
    });
    if (await this.repo.findDocumentByKey(dto.key)) {
      // Already committed (repeat commit): keep the live object, just hand out a download URL.
      const { url } = await this.storage.presignDownload(dto.key);
      return { key: dto.key, url };
    }
    const head = await this.verifyObject(dto.key, "document");

    const result = await this.repo.upsertListingDocument({
      organizationId,
      listingId: dto.entityId,
      kind: documentKind,
      r2Key: dto.key,
      fileName: fileName.trim(),
      mimeType: head.mimeType,
      sizeBytes: head.sizeBytes,
    });
    if (result.kind === "not_found") {
      throw notFound("Listing not found.");
    }
    const [download] = await Promise.all([
      this.storage.presignDownload(dto.key),
      this.deleteReplaced(result.previousKey, dto.key, {
        kind: "document",
        orgSegment: organizationId,
      }),
    ]);
    return { key: dto.key, url: download.url };
  }

  private async commitBrandingImage(
    user: AccessTokenPayload,
    organizationId: string,
    dto: CommitDto,
    { kind, field }: { kind: BrandingKind; field: BrandingImageField },
  ): Promise<CommitResponse> {
    assertBrandingAdmin(user);
    if (dto.entityId !== organizationId) {
      throw validationError("entityId must be the organization id.", [
        { field: "entityId", message: "Not the current organization." },
      ]);
    }
    const owner: KeyOwner = { kind, orgSegment: organizationId };
    assertKeyOf(dto.key, owner);
    const url = this.storage.publicUrl(dto.key);
    if ((await this.repo.findBrandingImage(organizationId, field)) === url) {
      return { key: dto.key, url }; // repeat commit of the live image
    }
    await this.verifyObject(dto.key, kind);

    const result = await this.repo.updateBrandingImage(organizationId, field, url);
    if (!result) {
      throw notFound("Branding is not configured for this organization.");
    }
    await this.deleteReplaced(this.storage.keyFromPublicUrl(result.previousUrl), dto.key, owner);
    return { key: dto.key, url };
  }

  private async commitAvatar(user: AccessTokenPayload, dto: CommitDto): Promise<CommitResponse> {
    const target = await this.loadAvatarTarget(dto.entityId, user);
    const owner: KeyOwner = {
      kind: "avatar",
      orgSegment: target.organization_id ?? NO_ORG_SEGMENT,
      userId: target.id,
    };
    assertKeyOf(dto.key, owner);
    const url = this.storage.publicUrl(dto.key);
    if (target.avatarUrl === url) {
      return { key: dto.key, url }; // repeat commit of the live avatar
    }
    await this.verifyObject(dto.key, "avatar");

    const { previousUrl } = await this.repo.updateUserAvatar(target.id, url);
    await this.deleteReplaced(this.storage.keyFromPublicUrl(previousUrl), dto.key, owner);
    return { key: dto.key, url };
  }

  /** Tenant lookup (404) + the PATCH /listings/:id edit policy (403). */
  private async assertCanEditListingById(
    listingId: string,
    user: AccessTokenPayload,
  ): Promise<void> {
    const listing = await this.repo.findListingForEdit(listingId);
    if (!listing) {
      throw notFound("Listing not found.");
    }
    assertCanEditListing(listing, user);
  }

  /** Self, ORG_ADMIN of the same org, or sysadmin; same-org others 403, else 404 (no leak). */
  private async loadAvatarTarget(userId: string, user: AccessTokenPayload): Promise<AvatarTarget> {
    const target = await this.repo.findAvatarTarget(userId);
    if (target && (target.id === user.sub || user.role === Role.SYSTEM_ADMINISTRATOR)) {
      return target;
    }
    if (!target || target.organization_id !== user.organization_id) {
      throw notFound("User not found.");
    }
    if (user.role !== Role.ORG_ADMIN) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Cannot update another user's avatar.",
      });
    }
    return target;
  }

  /**
   * The uploaded object must exist (400 `FILE_NOT_UPLOADED`) with an allowed real type and size
   * — the presigned PUT binds neither size nor, for every client, the type. A rejected object is
   * deleted (best effort) so it does not linger as an orphan.
   */
  private async verifyObject(
    key: string,
    kind: UploadKind,
  ): Promise<{ mimeType: string; sizeBytes: number }> {
    const head = await this.storage.headObject(key);
    if (!head) {
      throw new BadRequestException({
        code: "FILE_NOT_UPLOADED",
        message: "No uploaded file was found for this key — upload it before committing.",
      });
    }
    const rule = UPLOAD_RULES[kind];
    const mimeType = baseMime(head.contentType);
    const sizeBytes = head.contentLength ?? 0;
    const errors: FieldError[] = [];
    if (mimeType === null || !rule.mimeTypes.includes(mimeType)) {
      errors.push({
        field: "mimeType",
        message: `Uploaded file type ${mimeType ?? "unknown"} is not allowed for ${kind}.`,
      });
    }
    if (sizeBytes < 1 || sizeBytes > rule.maxBytes) {
      errors.push({
        field: "sizeBytes",
        message: `Uploaded file size must be 1..${rule.maxBytes} bytes for ${kind}.`,
      });
    }
    if (mimeType === null || errors.length > 0) {
      await this.storage.deleteObject(key);
      throw validationError("The uploaded file failed validation.", errors);
    }
    return { mimeType, sizeBytes };
  }

  /**
   * Best-effort cleanup of the object a commit replaced — only a different key the API issued
   * for the same owner (never seeded / external URLs).
   */
  private async deleteReplaced(
    previousKey: string | null,
    currentKey: string,
    owner: KeyOwner,
  ): Promise<void> {
    if (previousKey !== currentKey && isKeyOf(previousKey, owner)) {
      await this.storage.deleteObject(previousKey as string);
    }
  }
}

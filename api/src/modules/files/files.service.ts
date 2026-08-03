import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DocumentKind } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { StorageService } from "../../common/services/storage.service";
import { FilesRepository } from "./files.repository";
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

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
};

const MAX_PHOTOS_PER_LISTING = 50;
const DOCUMENT_KINDS = new Set<string>(Object.values(DocumentKind));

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

@Injectable()
export class FilesService {
  constructor(
    private readonly storage: StorageService,
    private readonly repo: FilesRepository,
  ) {}

  async presignUpload(
    user: AccessTokenPayload,
    organizationId: string,
    dto: PresignUploadDto,
  ): Promise<PresignUploadResponse> {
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
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Upload request failed validation.",
        errors,
      });
    }

    const ext = MIME_EXT[dto.mimeType];
    if (!ext) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Unsupported MIME type.",
        errors: [{ field: "mimeType", message: "No file extension mapping for this MIME type." }],
      });
    }

    const entityId = dto.kind === "avatar" ? (dto.entityId ?? user.sub) : dto.entityId;
    const key = this.storage.buildKey({
      organizationId,
      kind: dto.kind,
      ext,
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

  async presignDownload(
    organizationId: string,
    dto: PresignDownloadDto,
  ): Promise<PresignDownloadResponse> {
    if (!dto.key.includes("/documents/")) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "presign-download is only available for private documents.",
        errors: [{ field: "key", message: "Not a document key." }],
      });
    }
    if (!dto.key.startsWith(`${organizationId}/`)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Cannot access an object outside your organization.",
      });
    }
    return this.storage.presignDownload(dto.key);
  }

  async commit(
    user: AccessTokenPayload,
    organizationId: string,
    dto: CommitDto,
  ): Promise<CommitResponse> {
    switch (dto.entity) {
      case "listing-photo":
        return this.commitListingPhoto(dto);
      case "listing-document":
        return this.commitListingDocument(dto);
      case "branding-logo":
        return this.commitBrandingLogo(organizationId, dto);
      case "avatar":
        return this.commitAvatar(user, dto);
    }
  }

  private async commitListingPhoto(dto: CommitDto): Promise<CommitResponse> {
    const listing = await this.repo.findListing(dto.entityId);
    if (!listing) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Listing not found." });
    }
    const count = await this.repo.countListingPhotos(dto.entityId);
    if (count >= MAX_PHOTOS_PER_LISTING) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: `A listing can have at most ${MAX_PHOTOS_PER_LISTING} photos.`,
        errors: [{ field: "entityId", message: "Photo limit reached for this listing." }],
      });
    }
    const meta = dto.meta ?? {};
    const url = this.storage.publicUrl(dto.key);
    await this.repo.createListingPhoto({
      listing_id: dto.entityId,
      r2Key: dto.key,
      url,
      caption: typeof meta.caption === "string" ? meta.caption : null,
      position: typeof meta.position === "number" ? meta.position : 0,
      width: typeof meta.width === "number" ? meta.width : null,
      height: typeof meta.height === "number" ? meta.height : null,
    });
    return { key: dto.key, url };
  }

  private async commitListingDocument(dto: CommitDto): Promise<CommitResponse> {
    const listing = await this.repo.findListing(dto.entityId);
    if (!listing) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Listing not found." });
    }
    const meta = dto.meta ?? {};
    const kind = meta.kind;
    const fileName = meta.fileName;
    const mimeType = meta.mimeType;
    const sizeBytes = meta.sizeBytes;
    if (
      typeof kind !== "string" ||
      !DOCUMENT_KINDS.has(kind) ||
      typeof fileName !== "string" ||
      typeof mimeType !== "string" ||
      typeof sizeBytes !== "number"
    ) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message:
          "listing-document commit requires meta.kind (DocumentKind), fileName, mimeType, sizeBytes.",
        errors: [{ field: "meta", message: "Invalid or missing document metadata." }],
      });
    }
    await this.repo.upsertListingDocument({
      listing_id: dto.entityId,
      kind: kind as DocumentKind,
      r2Key: dto.key,
      fileName,
      mimeType,
      sizeBytes,
    });
    const download = await this.storage.presignDownload(dto.key);
    return { key: dto.key, url: download.url };
  }

  private async commitBrandingLogo(
    organizationId: string,
    dto: CommitDto,
  ): Promise<CommitResponse> {
    const url = this.storage.publicUrl(dto.key);
    const result = await this.repo.updateBrandingLogo(organizationId, url);
    if (result.count === 0) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "Branding is not configured for this organization.",
      });
    }
    return { key: dto.key, url };
  }

  private async commitAvatar(user: AccessTokenPayload, dto: CommitDto): Promise<CommitResponse> {
    const target = await this.repo.findUser(dto.entityId);
    if (!target) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "User not found." });
    }
    const isSelf = target.id === user.sub;
    const isPrivileged =
      user.role === "SYSTEM_ADMINISTRATOR" ||
      (user.role === "ORG_ADMIN" && target.organization_id === user.organization_id);
    if (!isSelf && !isPrivileged) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Cannot update another user's avatar.",
      });
    }
    const url = this.storage.publicUrl(dto.key);
    await this.repo.updateUserAvatar(dto.entityId, url);
    return { key: dto.key, url };
  }
}

import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";
import { AccessTokenPayload } from "../auth/auth.types";
import { StorageService } from "../../common/services/storage.service";
import { FilesRepository } from "./files.repository";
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
      errors.push({ field: "listingId", message: `listingId is required for ${dto.kind} uploads.` });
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
}

import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "crypto";

/** Presign validity: 5 minutes for both upload and download (api/CLAUDE.md §7). */
const PRESIGN_TTL_SECONDS = 300;

export interface BuildKeyInput {
  organizationId: string;
  kind: string;
  ext: string;
  listingId?: string;
  documentKind?: string;
  entityId?: string;
}

export interface PresignUploadInput {
  key: string;
  mimeType: string;
  sizeBytes: number;
  public: boolean;
}

export interface PresignUploadResult {
  url: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresAt: string;
}

export interface PresignDownloadResult {
  url: string;
  expiresAt: string;
}

@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBase: string;

  constructor(private readonly config: ConfigService) {
    const accountId = this.config.get<string>("R2_ACCOUNT_ID") ?? "";
    const accessKeyId = this.config.get<string>("R2_ACCESS_KEY_ID") ?? "";
    const secretAccessKey = this.config.get<string>("R2_SECRET_ACCESS_KEY") ?? "";
    this.bucket = this.config.get<string>("R2_BUCKET_NAME") ?? "";
    this.publicBase = (this.config.get<string>("R2_PUBLIC_URL") ?? "").replace(/\/+$/, "");

    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  /**
   * R2 object key per api/CLAUDE.md §7:
   *   photo:       {orgId}/listings/{listingId}/photos/{uuid}.{ext}
   *   document:    {orgId}/listings/{listingId}/documents/{kind}/{uuid}.{ext}
   *   logo:        {orgId}/branding/logo.{ext}
   *   login-image: {orgId}/branding/login.{ext}
   *   avatar:      {orgId}/avatars/{userId}.{ext}
   */
  buildKey(input: BuildKeyInput): string {
    const { organizationId, kind, ext, listingId, documentKind, entityId } = input;
    switch (kind) {
      case "photo":
        return `${organizationId}/listings/${listingId}/photos/${randomUUID()}.${ext}`;
      case "document":
        return `${organizationId}/listings/${listingId}/documents/${documentKind}/${randomUUID()}.${ext}`;
      case "logo":
        return `${organizationId}/branding/logo.${ext}`;
      case "login-image":
        return `${organizationId}/branding/login.${ext}`;
      case "avatar":
        return `${organizationId}/avatars/${entityId}.${ext}`;
      default:
        throw new Error(`Unknown upload kind: ${kind}`);
    }
  }

  /** Prepend the CDN base URL to a public object key. */
  publicUrl(key: string): string {
    return `${this.publicBase}/${key}`;
  }

  /**
   * Presign a PUT upload. R2 has no per-object ACL — object visibility is a
   * bucket-level binding — so `public` does not change the command; the caller
   * (FilesService) uses it only to decide whether to hand back a CDN URL.
   */
  async presignUpload(input: PresignUploadInput): Promise<PresignUploadResult> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: input.key,
      ContentType: input.mimeType,
    });
    const url = await getSignedUrl(this.client, command, { expiresIn: PRESIGN_TTL_SECONDS });
    return {
      url,
      method: "PUT",
      headers: { "Content-Type": input.mimeType },
      expiresAt: this.expiresAt(),
    };
  }

  async presignDownload(key: string): Promise<PresignDownloadResult> {
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    const url = await getSignedUrl(this.client, command, { expiresIn: PRESIGN_TTL_SECONDS });
    return { url, expiresAt: this.expiresAt() };
  }

  private expiresAt(): string {
    return new Date(Date.now() + PRESIGN_TTL_SECONDS * 1000).toISOString();
  }
}

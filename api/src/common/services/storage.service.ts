import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "crypto";
import { UploadKind } from "../../modules/files/dto/presign-upload.dto";

/** Presign validity: 5 minutes for both upload and download (api/CLAUDE.md §7). */
const PRESIGN_TTL_SECONDS = 300;

/** Org segment of keys owned by a user without an organization (sysadmin avatars). */
export const NO_ORG_SEGMENT = "_user";

export interface BuildKeyInput {
  /** `null` only for an avatar of a user without an organization (→ `_user`). */
  organizationId: string | null;
  kind: UploadKind;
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

export interface ObjectHead {
  contentType: string | null;
  contentLength: number | null;
}

/**
 * S3-compatible object storage: Cloudflare R2 in production, any S3 endpoint
 * (local MinIO) in development. Storage is optional — without credentials the
 * API still boots and the files endpoints answer 503 STORAGE_NOT_CONFIGURED.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  /** Talks to storage from the API process (HeadObject, DeleteObject). */
  private readonly client: S3Client;
  /** Only signs browser URLs (no network) — may point at a host-reachable endpoint. */
  private readonly presignClient: S3Client;
  private readonly bucket: string;
  private readonly publicBase: string;
  private readonly configured: boolean;

  constructor(private readonly config: ConfigService) {
    const read = (name: string): string => (this.config.get<string>(name) ?? "").trim();
    const accountId = read("R2_ACCOUNT_ID");
    const credentials = {
      accessKeyId: read("R2_ACCESS_KEY_ID"),
      secretAccessKey: read("R2_SECRET_ACCESS_KEY"),
    };
    this.bucket = read("R2_BUCKET_NAME");
    this.publicBase = read("R2_PUBLIC_URL").replace(/\/+$/, "");

    const endpoint =
      read("R2_ENDPOINT") || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
    const presignEndpoint = read("R2_PRESIGN_ENDPOINT") || endpoint;
    const forcePathStyle = read("R2_FORCE_PATH_STYLE").toLowerCase() === "true";

    this.configured = Boolean(
      credentials.accessKeyId && credentials.secretAccessKey && this.bucket && endpoint,
    );

    const makeClient = (url: string): S3Client =>
      new S3Client({
        region: "auto",
        endpoint: url || undefined,
        forcePathStyle,
        credentials,
        // The SDK's default flexible checksums would sign a CRC32 of an empty
        // body into presigned PUT URLs, which the browser upload cannot match
        // (R2 rejects it). Only send checksums when an operation requires them.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      });
    this.client = makeClient(endpoint);
    this.presignClient = presignEndpoint === endpoint ? this.client : makeClient(presignEndpoint);

    if (!this.configured) {
      this.logger.warn(
        "Object storage is not configured (R2_* empty) — file uploads are disabled; " +
          "the files endpoints answer 503 STORAGE_NOT_CONFIGURED.",
      );
    }
  }

  /** Access key, secret, bucket and an endpoint (explicit or from R2_ACCOUNT_ID) are all set. */
  isConfigured(): boolean {
    return this.configured;
  }

  assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException({
        code: "STORAGE_NOT_CONFIGURED",
        message: "File storage is not configured on this server.",
      });
    }
  }

  /**
   * Object key per api/CLAUDE.md §7. Every key carries a uuid, so an upload
   * never overwrites a live object and CDN / browser caches stay correct:
   *   photo:       {orgId}/listings/{listingId}/photos/{uuid}.{ext}
   *   document:    {orgId}/listings/{listingId}/documents/{kind}/{uuid}.{ext}
   *   logo:        {orgId}/branding/logo-{uuid}.{ext}
   *   login-image: {orgId}/branding/login-{uuid}.{ext}
   *   avatar:      {orgId|"_user"}/avatars/{userId}-{uuid}.{ext}
   * Parsed back by `parseKey` (modules/files/file-keys.ts).
   */
  buildKey(input: BuildKeyInput): string {
    const { kind, ext, listingId, documentKind, entityId } = input;
    if (input.organizationId === null && kind !== "avatar") {
      throw new Error(`A ${kind} key needs an organization`);
    }
    const org = input.organizationId ?? NO_ORG_SEGMENT;
    const uuid = randomUUID();
    switch (kind) {
      case "photo":
        return `${org}/listings/${listingId}/photos/${uuid}.${ext}`;
      case "document":
        return `${org}/listings/${listingId}/documents/${documentKind}/${uuid}.${ext}`;
      case "logo":
        return `${org}/branding/logo-${uuid}.${ext}`;
      case "login-image":
        return `${org}/branding/login-${uuid}.${ext}`;
      case "avatar":
        return `${org}/avatars/${entityId}-${uuid}.${ext}`;
    }
  }

  /** Prepend the CDN base URL to a public object key. */
  publicUrl(key: string): string {
    return `${this.publicBase}/${key}`;
  }

  /** Inverse of `publicUrl`: the key behind one of our CDN URLs, else `null` (external URL). */
  keyFromPublicUrl(url: string | null): string | null {
    const prefix = `${this.publicBase}/`;
    return url?.startsWith(prefix) ? url.slice(prefix.length) : null;
  }

  /**
   * Presign a PUT upload. R2 has no per-object ACL — object visibility is a
   * bucket-level binding — so `public` does not change the command; the caller
   * (FilesService) uses it only to decide whether to hand back a CDN URL.
   */
  async presignUpload(input: PresignUploadInput): Promise<PresignUploadResult> {
    this.assertConfigured();
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: input.key,
      ContentType: input.mimeType,
    });
    const url = await getSignedUrl(this.presignClient, command, {
      expiresIn: PRESIGN_TTL_SECONDS,
    });
    return {
      url,
      method: "PUT",
      headers: { "Content-Type": input.mimeType },
      expiresAt: this.expiresAt(),
    };
  }

  async presignDownload(key: string): Promise<PresignDownloadResult> {
    this.assertConfigured();
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    const url = await getSignedUrl(this.presignClient, command, {
      expiresIn: PRESIGN_TTL_SECONDS,
    });
    return { url, expiresAt: this.expiresAt() };
  }

  /** Real type / size of a stored object; `null` when it does not exist. Other errors rethrow. */
  async headObject(key: string): Promise<ObjectHead | null> {
    this.assertConfigured();
    try {
      const res = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { contentType: res.ContentType ?? null, contentLength: res.ContentLength ?? null };
    } catch (err) {
      if (isNotFound(err)) {
        return null;
      }
      throw err;
    }
  }

  /** Best effort: never throws (logs instead); skipped with a warning when storage is off. */
  async deleteObject(key: string): Promise<void> {
    if (!this.configured) {
      this.logger.warn(`Storage not configured — skipped deleting ${key}`);
      return;
    }
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (err) {
      this.logger.warn(
        `Failed to delete object ${key}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private expiresAt(): string {
    return new Date(Date.now() + PRESIGN_TTL_SECONDS * 1000).toISOString();
  }
}

function isNotFound(err: unknown): boolean {
  if (typeof err !== "object" || err === null) {
    return false;
  }
  const { name, $metadata } = err as { name?: unknown; $metadata?: { httpStatusCode?: unknown } };
  return name === "NotFound" || name === "NoSuchKey" || $metadata?.httpStatusCode === 404;
}

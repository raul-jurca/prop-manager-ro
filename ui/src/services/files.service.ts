import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { validationErrorFields } from "@/lib/api-errors";
import { delay } from "@/lib/delay";
import {
  normalizeMimeType,
  UploadRejectedError,
  validateUpload,
  type UploadRejectReason,
} from "@/lib/upload-rules";
import {
  mockAvatarFor,
  mockFiles,
  objectUrlFor,
  revokeObjectUrl,
  sampleDocumentUrlFor,
  setMockAvatar,
} from "@/data/mock-files";
import { brandingService } from "@/services/branding.service";
import { saveBranding } from "@/data/mock-branding";
import { mockUserOrgId } from "@/data/mock-system-organizations";
import { applyUploadedBrandingImage, BRANDING_IMAGE_FIELD } from "@/lib/tenant-branding";
import type {
  CommitEntity,
  CommitInput,
  CommitResponse,
  PresignDownloadResponse,
  PresignUploadInput,
  PresignUploadResponse,
  UploadInput,
  UploadKind,
} from "@/types/file.types";

const COMMIT_ENTITY: Record<UploadKind, CommitEntity> = {
  photo: "listing-photo",
  document: "listing-document",
  logo: "branding-logo",
  "login-image": "branding-login-image",
  avatar: "avatar",
};

const UPLOAD_FAILED = "UPLOAD_FAILED";

/** `?organizationId=` for a SYSTEM_ADMINISTRATOR (the API ignores it for everyone else). */
function withOrg(path: string, organizationId?: string): string {
  return organizationId ? `${path}?organizationId=${encodeURIComponent(organizationId)}` : path;
}

/** The id the commit writes to: the listing, the organization or the user. */
function entityIdOf(input: UploadInput): string {
  switch (input.kind) {
    case "photo":
    case "document":
      return input.listingId;
    case "logo":
    case "login-image":
      return input.organizationId;
    case "avatar":
      return input.userId;
  }
}

function presignBody(input: UploadInput, mimeType: string): PresignUploadInput {
  const base = {
    kind: input.kind,
    mimeType,
    sizeBytes: input.file.size,
    fileName: input.file.name,
  };
  switch (input.kind) {
    case "photo":
      return { ...base, listingId: input.listingId };
    case "document":
      return { ...base, listingId: input.listingId, documentKind: input.documentKind };
    case "avatar":
      return { ...base, entityId: input.userId };
    default:
      return base;
  }
}

function commitMeta(input: UploadInput): Record<string, unknown> | undefined {
  if (input.kind === "document") {
    return { ...input.meta, kind: input.documentKind, fileName: input.file.name };
  }
  return input.meta;
}

/** The API's own format / size verdict on the file (presign or commit `VALIDATION_ERROR`). */
function serverRejectReason(err: unknown, kind: UploadKind): UploadRejectReason | null {
  const fields = validationErrorFields(err) ?? [];
  if (fields.includes("mimeType")) return "type";
  if (fields.includes("sizeBytes")) return "size";
  // A photo commit's `entityId` error is the per-listing limit (`MAX_LISTING_PHOTOS`).
  if (kind === "photo" && fields.includes("entityId")) return "limit";
  return null;
}

function presignUpload(
  body: PresignUploadInput,
  organizationId?: string,
): Promise<PresignUploadResponse> {
  return apiClient.post<PresignUploadResponse>(
    withOrg("/files/presign-upload", organizationId),
    body,
  );
}

/**
 * Browser → storage `PUT`: a plain `fetch` to the presigned URL with exactly the signed headers —
 * never `apiClient` (no `Authorization`, no cookies, no JSON `Content-Type`, no base URL).
 */
async function putObject(
  presigned: PresignUploadResponse,
  file: File,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(presigned.url, {
      method: presigned.method,
      headers: presigned.headers,
      body: file,
      signal,
    });
  } catch (err) {
    // A cancelled upload stays an abort; anything else (network, CORS) is an upload failure.
    if (signal?.aborted) throw err;
    throw new ApiError(0, "Upload failed", { code: UPLOAD_FAILED });
  }
  if (!response.ok) {
    throw new ApiError(response.status, "Upload failed", { code: UPLOAD_FAILED });
  }
}

function commit(input: CommitInput, organizationId?: string): Promise<CommitResponse> {
  return apiClient.post<CommitResponse>(withOrg("/files/commit", organizationId), input);
}

let mockSeq = 0;

/** A document has one key per listing + kind (the API upserts by kind), so a replace overwrites it. */
function mockKey(input: UploadInput): string {
  if (input.kind === "document") return `mock/document/${input.listingId}/${input.documentKind}`;
  return `mock/${input.kind}/${Date.now().toString(36)}-${++mockSeq}`;
}

/** Drops a demo upload that is no longer shown anywhere (and revokes its object URL). */
function releaseMockFile(url: string | null): void {
  if (!url) return;
  for (const [k, f] of mockFiles) {
    if (f.url === url) {
      revokeObjectUrl(url);
      mockFiles.delete(k);
    }
  }
}

async function mockUpload(input: UploadInput, mimeType: string): Promise<CommitResponse> {
  await delay(300);
  input.signal?.throwIfAborted();
  const { file } = input;
  const key = mockKey(input);
  const url = objectUrlFor(file, mimeType);
  const replaced = mockFiles.get(key)?.url;
  if (replaced) revokeObjectUrl(replaced);
  mockFiles.set(key, { url, fileName: file.name, mimeType, sizeBytes: file.size });
  if (input.kind === "avatar") {
    // The previous avatar is no longer shown anywhere: release its file.
    releaseMockFile(mockAvatarFor(input.userId));
    setMockAvatar(input.userId, url);
  }
  if (input.kind === "logo" || input.kind === "login-image") {
    // Like the API commit: the org branding takes the URL at once (in memory only — see
    // `saveBranding`), and the image it replaces is released.
    const current = await brandingService.getByOrgId(input.organizationId);
    releaseMockFile(current[BRANDING_IMAGE_FIELD[input.kind]]);
    saveBranding(
      mockUserOrgId(input.organizationId),
      applyUploadedBrandingImage(current, input.kind, url),
      { persist: false },
    );
  }
  return { key, url };
}

export const filesService = {
  /**
   * Validate (§7 rules, before any request) → presign → `PUT` to storage → commit. Resolves to the
   * committed `{ key, url }`. A file the client or the API refuses for its format / size rejects
   * with `UploadRejectedError`; storage / API failures reject with `ApiError` (`UPLOAD_FAILED`
   * for the storage `PUT`). Demo mode: same validation, then an object URL in the mock store.
   */
  async upload(input: UploadInput): Promise<CommitResponse> {
    const verdict = validateUpload(input.kind, input.file);
    if (!verdict.ok) throw new UploadRejectedError(input.kind, verdict.reason);
    const mimeType = normalizeMimeType(input.file.type);

    if (USE_MOCKS) return mockUpload(input, mimeType);

    // Branding targets always carry their organization (the sysadmin editor needs it).
    const { organizationId } = input;
    try {
      const presigned = await presignUpload(presignBody(input, mimeType), organizationId);
      await putObject(presigned, input.file, input.signal);
      // Cancelled while the PUT finished: never attach the file.
      input.signal?.throwIfAborted();
      return await commit(
        {
          key: presigned.key,
          entity: COMMIT_ENTITY[input.kind],
          entityId: entityIdOf(input),
          meta: commitMeta(input),
        },
        organizationId,
      );
    } catch (err) {
      const reason = serverRejectReason(err, input.kind);
      if (reason) throw new UploadRejectedError(input.kind, reason, { cause: err });
      throw err;
    }
  },

  /** A 5-minute signed URL for a committed listing document (`key` = `ListingDocument.key`). */
  async presignDownload(key: string, organizationId?: string): Promise<PresignDownloadResponse> {
    if (USE_MOCKS) {
      await delay(150);
      return {
        // Demo-seeded documents were never uploaded: open the sample PDF for them.
        url: mockFiles.get(key)?.url ?? sampleDocumentUrlFor(),
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      };
    }
    return apiClient.post<PresignDownloadResponse>(
      withOrg("/files/presign-download", organizationId),
      {
        key,
      },
    );
  },

  /** `DELETE /listings/:id/photos/:photoId` (204) — the row, then the object best effort. */
  async deleteListingPhoto(
    listingId: string,
    photoId: string,
    organizationId?: string,
  ): Promise<void> {
    if (USE_MOCKS) {
      await delay(200);
      return;
    }
    await apiClient.delete(
      withOrg(
        `/listings/${encodeURIComponent(listingId)}/photos/${encodeURIComponent(photoId)}`,
        organizationId,
      ),
    );
  },
};

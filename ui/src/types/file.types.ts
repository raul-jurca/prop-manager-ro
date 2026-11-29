/**
 * Files API wire types (`api/CLAUDE.md` §3 FILES / §7). The responses are raw, not enveloped.
 */

/** `presign-upload` `kind` — one per §7 row. */
export type UploadKind = "photo" | "document" | "logo" | "login-image" | "avatar";

/** `commit` `entity` — what the committed key is written to. */
export type CommitEntity =
  "listing-photo" | "listing-document" | "branding-logo" | "branding-login-image" | "avatar";

/** API `DocumentKind` enum (Prisma). The editor's UI keys use `-` (`poze-pro`). */
export type DocumentKind =
  "contract" | "autorizatie" | "energetic" | "buletin" | "iban" | "asigurare" | "poze_pro";

/** Body of `POST /files/presign-upload`. */
export interface PresignUploadInput {
  kind: UploadKind;
  /** photo / document. */
  listingId?: string;
  /** document. */
  documentKind?: DocumentKind;
  /** avatar: the user whose avatar it is (default the caller). */
  entityId?: string;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}

/** `POST /files/presign-upload` → where and how the browser PUTs the file. */
export interface PresignUploadResponse {
  key: string;
  url: string;
  method: "PUT";
  /** Exactly the headers the PUT must send (the signed `Content-Type`). */
  headers: Record<string, string>;
  /** ISO date-time. */
  expiresAt: string;
  /** Public kinds only. */
  publicUrl?: string;
}

/** Body of `POST /files/commit`. */
export interface CommitInput {
  key: string;
  entity: CommitEntity;
  /** Listing id (photo / document), organization id (branding) or user id (avatar). */
  entityId: string;
  /** `listing-document`: `{ kind, fileName }`; `listing-photo`: optional `caption` / `width` / `height`. */
  meta?: Record<string, unknown>;
}

/** `POST /files/commit` → the stored key and its URL (public, or a 5-min signed URL for a document). */
export interface CommitResponse {
  key: string;
  url: string;
}

/** `POST /files/presign-download` → a 5-min signed GET URL for a private listing document. */
export interface PresignDownloadResponse {
  url: string;
  /** ISO date-time. */
  expiresAt: string;
}

/** Where an upload goes — the kind decides the commit entity and the entity id. */
export type UploadTarget =
  | { kind: "photo"; listingId: string }
  | { kind: "document"; listingId: string; documentKind: DocumentKind }
  | { kind: "logo" | "login-image"; organizationId: string }
  | { kind: "avatar"; userId: string };

/** `filesService.upload` input: validate → presign → PUT → commit. */
export type UploadInput = UploadTarget & {
  file: File;
  /** Extra commit `meta` (e.g. a photo caption). The document `kind` / `fileName` are added for you. */
  meta?: Record<string, unknown>;
  /**
   * Sent as `?organizationId=` (a SYSTEM_ADMINISTRATOR acting on an organization; ignored by the API
   * for everyone else). Branding targets always send their `organizationId`.
   */
  organizationId?: string;
  signal?: AbortSignal;
};

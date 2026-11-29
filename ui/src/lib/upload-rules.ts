import type { DocumentKind, UploadKind } from "@/types/file.types";

const MB = 1024 * 1024;

export interface UploadRule {
  /** Accepted MIME types, lowercase. */
  mimeTypes: readonly string[];
  maxBytes: number;
}

/**
 * Client copy of the API upload contract (`api/CLAUDE.md` §7). It must stay identical to
 * `UPLOAD_RULES` in `api/src/modules/files/files.service.ts` — change both together.
 */
export const UPLOAD_RULES: Record<UploadKind, UploadRule> = {
  photo: { mimeTypes: ["image/jpeg", "image/png", "image/webp"], maxBytes: 10 * MB },
  document: { mimeTypes: ["application/pdf", "image/jpeg", "image/png"], maxBytes: 20 * MB },
  logo: { mimeTypes: ["image/svg+xml", "image/png", "image/webp"], maxBytes: 2 * MB },
  "login-image": { mimeTypes: ["image/jpeg", "image/png", "image/webp"], maxBytes: 5 * MB },
  avatar: { mimeTypes: ["image/jpeg", "image/png", "image/webp"], maxBytes: 2 * MB },
};

/** API `MAX_PHOTOS_PER_LISTING`. */
export const MAX_LISTING_PHOTOS = 50;

const TYPE_LABELS: Record<string, string> = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/webp": "WebP",
  "image/svg+xml": "SVG",
  "application/pdf": "PDF",
};

/** `limit`: the listing already has `MAX_LISTING_PHOTOS` (API only — the client cannot count them). */
export type UploadRejectReason = "type" | "size" | "empty" | "limit";

export type UploadValidation =
  | { ok: true }
  | {
      ok: false;
      reason: Exclude<UploadRejectReason, "limit">;
      /** The kind's size limit in MB. */
      maxMb: number;
      /** The kind's accepted MIME types. */
      accept: readonly string[];
    };

/** The kind's size limit in whole MB. */
export function maxUploadMb(kind: UploadKind): number {
  return UPLOAD_RULES[kind].maxBytes / MB;
}

/**
 * A file size for display in the UI language: `"850 KB"`, `"2.4 MB"` / `"2,4 MB"` (at least
 * `"1 KB"`; a size that rounds to 1024 KB shows as MB).
 */
export function formatFileSize(bytes: number, language: string): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  if (kb < 1024) return `${number.format(kb)} KB`;
  return `${number.format(bytes / MB)} MB`;
}

/** `<input type="file" accept>` value for a kind. */
export function acceptAttr(kind: UploadKind): string {
  return UPLOAD_RULES[kind].mimeTypes.join(",");
}

/** Human list of the kind's formats, e.g. `"JPEG, PNG, WebP"` (for the "type" error). */
export function allowedTypesLabel(kind: UploadKind): string {
  return UPLOAD_RULES[kind].mimeTypes.map((m) => TYPE_LABELS[m] ?? m).join(", ");
}

/** Lowercased MIME type without parameters (what the presign request and the check use). */
export function normalizeMimeType(type: string): string {
  return type.split(";")[0].trim().toLowerCase();
}

/** Mirrors the API check: format first, then an empty file, then the size limit. */
export function validateUpload(
  kind: UploadKind,
  file: Pick<File, "type" | "size">,
): UploadValidation {
  const rule = UPLOAD_RULES[kind];
  const reject = (reason: Exclude<UploadRejectReason, "limit">): UploadValidation => ({
    ok: false,
    reason,
    maxMb: maxUploadMb(kind),
    accept: rule.mimeTypes,
  });
  if (!rule.mimeTypes.includes(normalizeMimeType(file.type))) return reject("type");
  if (file.size <= 0) return reject("empty");
  if (file.size > rule.maxBytes) return reject("size");
  return { ok: true };
}

/** A client-side or server-side rejection of the file itself (format / size / empty). */
export class UploadRejectedError extends Error {
  constructor(
    readonly kind: UploadKind,
    readonly reason: UploadRejectReason,
    options?: { cause?: unknown },
  ) {
    super(`Upload rejected (${kind}): ${reason}`, options);
    this.name = "UploadRejectedError";
  }
}

/** Every API `DocumentKind`. */
const DOCUMENT_KINDS: readonly DocumentKind[] = [
  "contract",
  "autorizatie",
  "energetic",
  "buletin",
  "iban",
  "asigurare",
  "poze_pro",
];

function isDocumentKind(value: string): value is DocumentKind {
  return (DOCUMENT_KINDS as readonly string[]).includes(value);
}

/**
 * UI document key → API `DocumentKind` (`poze-pro` → `poze_pro`), `null` for an unknown key; the
 * inverse of `documentKeyFromKind` (`lib/listing-form.ts`).
 */
export function documentKindFromKey(key: string): DocumentKind | null {
  const kind = key.replace(/-/g, "_");
  return isDocumentKind(kind) ? kind : null;
}

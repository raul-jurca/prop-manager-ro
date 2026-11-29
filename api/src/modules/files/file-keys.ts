import { DocumentKind } from "@prisma/client";
import { NO_ORG_SEGMENT } from "../../common/services/storage.service";
import { UploadKind } from "./dto/presign-upload.dto";

/** File extension used in object keys, per accepted MIME type (api/CLAUDE.md §7). */
export const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
};

export interface ParsedKey {
  /** The organization id, or `_user` for an avatar of a user without an organization. */
  orgSegment: string;
  kind: UploadKind;
  listingId?: string;
  documentKind?: DocumentKind;
  userId?: string;
}

const ID = "[A-Za-z0-9_-]+";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const EXT = `(?:${[...new Set(Object.values(MIME_EXT))].join("|")})`;
const DOC_KIND = `(?:${Object.values(DocumentKind).join("|")})`;

/** One entry per key shape; `userOrg` = may use the `_user` org segment. */
const KEY_SHAPES: {
  pattern: RegExp;
  userOrg?: boolean;
  parse: (m: RegExpExecArray) => ParsedKey;
}[] = [
  {
    pattern: new RegExp(`^(${ID})/listings/(${ID})/photos/${UUID}\\.${EXT}$`),
    parse: (m) => ({ orgSegment: m[1], kind: "photo", listingId: m[2] }),
  },
  {
    pattern: new RegExp(`^(${ID})/listings/(${ID})/documents/(${DOC_KIND})/${UUID}\\.${EXT}$`),
    parse: (m) => ({
      orgSegment: m[1],
      kind: "document",
      listingId: m[2],
      documentKind: m[3] as DocumentKind,
    }),
  },
  {
    pattern: new RegExp(`^(${ID})/branding/logo-${UUID}\\.${EXT}$`),
    parse: (m) => ({ orgSegment: m[1], kind: "logo" }),
  },
  {
    pattern: new RegExp(`^(${ID})/branding/login-${UUID}\\.${EXT}$`),
    parse: (m) => ({ orgSegment: m[1], kind: "login-image" }),
  },
  {
    pattern: new RegExp(`^(${ID})/avatars/(${ID})-${UUID}\\.${EXT}$`),
    userOrg: true,
    parse: (m) => ({ orgSegment: m[1], kind: "avatar", userId: m[2] }),
  },
];

/**
 * Inverse of `StorageService.buildKey`: what a key points at, or `null` when it
 * is not a key the API could have issued (unknown shape, `..` / empty segments,
 * characters outside `[A-Za-z0-9_-]` in ids). `_user` is only valid for avatars.
 */
export function parseKey(key: string): ParsedKey | null {
  for (const { pattern, userOrg, parse } of KEY_SHAPES) {
    const m = pattern.exec(key);
    if (m) {
      return m[1] === NO_ORG_SEGMENT && !userOrg ? null : parse(m);
    }
  }
  return null;
}

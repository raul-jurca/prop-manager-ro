import { DocumentKind } from "@prisma/client";
import { Matches } from "class-validator";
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

/** Characters allowed in an id segment of a key (cuids, seed ids). */
const ID_CHARS = "[A-Za-z0-9_-]";
const ID = `${ID_CHARS}+`;

/**
 * DTO decorator for ids that end up inside an object key (`listingId`, `entityId`): the
 * character set `parseKey` accepts, at most 64 long, so a key the API issues always parses back.
 */
export const IsKeyId = (): PropertyDecorator =>
  Matches(new RegExp(`^${ID_CHARS}{1,64}$`), {
    message: "$property must be 1-64 characters of A-Z, a-z, 0-9, _ or -",
  });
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

/** What a key must belong to: its kind and org segment, plus the listing / user when given. */
export interface KeyOwner {
  kind: UploadKind;
  orgSegment: string;
  listingId?: string;
  documentKind?: DocumentKind;
  userId?: string;
}

/**
 * True when `key` is a key the API issued for exactly that owner. Used to tie a committed key to
 * its entity and to decide whether a replaced / deleted object may be removed from storage
 * (seeded or external keys never match).
 */
export function isKeyOf(key: string | null, owner: KeyOwner): boolean {
  const parsed = key ? parseKey(key) : null;
  return (
    parsed !== null &&
    (Object.keys(owner) as (keyof KeyOwner)[]).every((field) => parsed[field] === owner[field])
  );
}

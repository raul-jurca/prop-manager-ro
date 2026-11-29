import { describe, expect, it } from "vitest";
import {
  acceptAttr,
  allowedTypesLabel,
  documentKindFromKey,
  formatFileSize,
  MAX_LISTING_PHOTOS,
  maxUploadMb,
  normalizeMimeType,
  UPLOAD_RULES,
  validateUpload,
} from "@/lib/upload-rules";
import { documentKeyFromKind, REQUIRED_DOCS } from "@/lib/listing-form";
import type { UploadKind } from "@/types/file.types";

const MB = 1024 * 1024;

const file = (type: string, size: number) => ({ type, size });

describe("upload-rules", () => {
  it("equals the api/CLAUDE.md §7 table (and api files.service.ts UPLOAD_RULES)", () => {
    expect(UPLOAD_RULES).toEqual({
      photo: { mimeTypes: ["image/jpeg", "image/png", "image/webp"], maxBytes: 10 * MB },
      document: { mimeTypes: ["application/pdf", "image/jpeg", "image/png"], maxBytes: 20 * MB },
      logo: { mimeTypes: ["image/svg+xml", "image/png", "image/webp"], maxBytes: 2 * MB },
      "login-image": { mimeTypes: ["image/jpeg", "image/png", "image/webp"], maxBytes: 5 * MB },
      avatar: { mimeTypes: ["image/jpeg", "image/png", "image/webp"], maxBytes: 2 * MB },
    });
    expect(MAX_LISTING_PHOTOS).toBe(50);
  });

  const kinds = Object.keys(UPLOAD_RULES) as UploadKind[];

  it.each(kinds)("%s: accepts every allowed type up to the limit", (kind) => {
    const { mimeTypes, maxBytes } = UPLOAD_RULES[kind];
    for (const type of mimeTypes) {
      expect(validateUpload(kind, file(type, 1))).toEqual({ ok: true });
      expect(validateUpload(kind, file(type, maxBytes))).toEqual({ ok: true });
    }
  });

  it.each(kinds)("%s: rejects a wrong type, an empty file and an oversize file", (kind) => {
    const { mimeTypes, maxBytes } = UPLOAD_RULES[kind];
    const reject = (reason: string) => ({
      ok: false,
      reason,
      maxMb: maxBytes / MB,
      accept: mimeTypes,
    });
    expect(validateUpload(kind, file("image/gif", 10))).toEqual(reject("type"));
    expect(validateUpload(kind, file("", 10))).toEqual(reject("type"));
    expect(validateUpload(kind, file(mimeTypes[0], 0))).toEqual(reject("empty"));
    expect(validateUpload(kind, file(mimeTypes[0], maxBytes + 1))).toEqual(reject("size"));
  });

  it("per-kind specifics: SVG only for logos, PDF only for documents", () => {
    expect(validateUpload("logo", file("image/svg+xml", 10)).ok).toBe(true);
    expect(validateUpload("photo", file("image/svg+xml", 10)).ok).toBe(false);
    expect(validateUpload("logo", file("image/jpeg", 10)).ok).toBe(false);
    expect(validateUpload("document", file("application/pdf", 10)).ok).toBe(true);
    expect(validateUpload("document", file("image/webp", 10)).ok).toBe(false);
    expect(validateUpload("avatar", file("application/pdf", 10)).ok).toBe(false);
  });

  it("ignores MIME case and parameters", () => {
    expect(normalizeMimeType("Image/JPEG; charset=binary")).toBe("image/jpeg");
    expect(validateUpload("photo", file("IMAGE/PNG", 10)).ok).toBe(true);
  });

  it("acceptAttr, allowedTypesLabel and maxUploadMb", () => {
    expect(acceptAttr("photo")).toBe("image/jpeg,image/png,image/webp");
    expect(acceptAttr("document")).toBe("application/pdf,image/jpeg,image/png");
    expect(allowedTypesLabel("logo")).toBe("SVG, PNG, WebP");
    expect(allowedTypesLabel("document")).toBe("PDF, JPEG, PNG");
    expect(maxUploadMb("document")).toBe(20);
    expect(maxUploadMb("avatar")).toBe(2);
  });

  it("documentKindFromKey inverts documentKeyFromKind for every editor document", () => {
    expect(documentKindFromKey("poze-pro")).toBe("poze_pro");
    expect(documentKindFromKey("contract")).toBe("contract");
    expect(documentKindFromKey("nope")).toBeNull();
    for (const doc of REQUIRED_DOCS) {
      const kind = documentKindFromKey(doc.key);
      expect(kind).not.toBeNull();
      expect(documentKeyFromKind(kind ?? "")).toBe(doc.key);
    }
  });
});

describe("formatFileSize", () => {
  it("shows KB below 1 MB (at least 1 KB) and MB with one decimal above", () => {
    expect(formatFileSize(1, "en")).toBe("1 KB");
    expect(formatFileSize(850 * 1024, "en")).toBe("850 KB");
    expect(formatFileSize(1024 * 1024, "en")).toBe("1 MB");
    expect(formatFileSize(2.45 * 1024 * 1024, "en")).toBe("2.5 MB");
  });

  it("switches to MB when the KB value would round to 1024", () => {
    expect(formatFileSize(1_048_500, "en")).toBe("1 MB");
  });

  it("uses the UI language's decimal separator", () => {
    expect(formatFileSize(2.45 * 1024 * 1024, "ro")).toBe("2,5 MB");
  });
});

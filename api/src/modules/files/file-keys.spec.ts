import { ConfigService } from "@nestjs/config";
import { Logger } from "@nestjs/common";
import {
  BuildKeyInput,
  NO_ORG_SEGMENT,
  StorageService,
} from "../../common/services/storage.service";
import { parseKey } from "./file-keys";

const U = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

describe("parseKey", () => {
  it.each([
    [
      `org1/listings/lst1/photos/${U}.jpg`,
      { orgSegment: "org1", kind: "photo", listingId: "lst1" },
    ],
    [
      `org1/listings/lst1/documents/contract/${U}.pdf`,
      { orgSegment: "org1", kind: "document", listingId: "lst1", documentKind: "contract" },
    ],
    [
      `org1/listings/lst1/documents/poze_pro/${U}.png`,
      { orgSegment: "org1", kind: "document", listingId: "lst1", documentKind: "poze_pro" },
    ],
    [`org1/branding/logo-${U}.svg`, { orgSegment: "org1", kind: "logo" }],
    [`org1/branding/login-${U}.webp`, { orgSegment: "org1", kind: "login-image" }],
    [`org1/avatars/usr9-${U}.jpg`, { orgSegment: "org1", kind: "avatar", userId: "usr9" }],
    [
      `${NO_ORG_SEGMENT}/avatars/sys1-${U}.png`,
      { orgSegment: NO_ORG_SEGMENT, kind: "avatar", userId: "sys1" },
    ],
    [
      `seed-org/avatars/seed-user-1-${U}.png`,
      { orgSegment: "seed-org", kind: "avatar", userId: "seed-user-1" },
    ],
  ])("parses %s", (key, expected) => {
    expect(parseKey(key)).toEqual(expected);
  });

  it.each([
    ["empty", ""],
    ["traversal", `org1/../org2/listings/lst1/photos/${U}.jpg`],
    ["traversal inside a listing", `org1/listings/../photos/${U}.jpg`],
    ["dot segment", `org1/listings/./photos/${U}.jpg`],
    ["empty segment", `org1//listings/lst1/photos/${U}.jpg`],
    ["leading slash", `/org1/listings/lst1/photos/${U}.jpg`],
    ["trailing junk", `org1/listings/lst1/photos/${U}.jpg/x`],
    ["no uuid", "org1/listings/lst1/photos/photo.jpg"],
    ["unknown extension", `org1/listings/lst1/photos/${U}.exe`],
    ["unknown document kind", `org1/listings/lst1/documents/passport/${U}.pdf`],
    ["legacy fixed logo key", "org1/branding/logo.png"],
    ["legacy fixed avatar key", "org1/avatars/usr9.jpg"],
    ["seed key outside §7", "org1/document/lst1-contract.pdf"],
    ["_user photo", `${NO_ORG_SEGMENT}/listings/lst1/photos/${U}.jpg`],
    ["_user logo", `${NO_ORG_SEGMENT}/branding/logo-${U}.png`],
    ["encoded slash", `org1%2F..%2Forg2/listings/lst1/photos/${U}.jpg`],
    ["uppercase uuid", `org1/listings/lst1/photos/${U.toUpperCase()}.jpg`],
  ])("rejects %s", (_label, key) => {
    expect(parseKey(key)).toBeNull();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("round-trips every key StorageService.buildKey issues", () => {
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const storage = new StorageService({ get: () => undefined } as unknown as ConfigService);
    const cases: BuildKeyInput[] = [
      { organizationId: "org1", kind: "photo", ext: "webp", listingId: "lst1" },
      {
        organizationId: "org1",
        kind: "document",
        ext: "pdf",
        listingId: "lst1",
        documentKind: "iban",
      },
      { organizationId: "org1", kind: "logo", ext: "svg" },
      { organizationId: "org1", kind: "login-image", ext: "jpg" },
      { organizationId: "org1", kind: "avatar", ext: "png", entityId: "usr1" },
      { organizationId: null, kind: "avatar", ext: "png", entityId: "sys1" },
    ];
    for (const input of cases) {
      const parsed = parseKey(storage.buildKey(input));
      expect(parsed).not.toBeNull();
      expect(parsed?.kind).toBe(input.kind);
      expect(parsed?.orgSegment).toBe(input.organizationId ?? NO_ORG_SEGMENT);
    }
  });
});

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest.fn().mockResolvedValue("https://signed.example/object"),
}));

import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ConfigService } from "@nestjs/config";
import { StorageService } from "./storage.service";

function makeConfig(): ConfigService {
  const values: Record<string, string> = {
    R2_ACCOUNT_ID: "acc123",
    R2_ACCESS_KEY_ID: "key",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET_NAME: "pms-assets",
    R2_PUBLIC_URL: "https://cdn.staymanager.app/",
  };
  return { get: (k: string): string | undefined => values[k] } as unknown as ConfigService;
}

describe("StorageService", () => {
  const service = new StorageService(makeConfig());

  describe("buildKey", () => {
    it("builds a photo key with a uuid under the listing", () => {
      const key = service.buildKey({
        organizationId: "org1",
        kind: "photo",
        ext: "jpg",
        listingId: "lst1",
      });
      expect(key).toMatch(/^org1\/listings\/lst1\/photos\/[0-9a-f-]{36}\.jpg$/);
    });

    it("nests a document key under its documentKind", () => {
      const key = service.buildKey({
        organizationId: "org1",
        kind: "document",
        ext: "pdf",
        listingId: "lst1",
        documentKind: "contract",
      });
      expect(key).toMatch(/^org1\/listings\/lst1\/documents\/contract\/[0-9a-f-]{36}\.pdf$/);
    });

    it("builds a fixed logo key", () => {
      expect(service.buildKey({ organizationId: "org1", kind: "logo", ext: "png" })).toBe(
        "org1/branding/logo.png",
      );
    });

    it("builds a fixed login-image key", () => {
      expect(service.buildKey({ organizationId: "org1", kind: "login-image", ext: "webp" })).toBe(
        "org1/branding/login.webp",
      );
    });

    it("builds an avatar key from entityId", () => {
      expect(
        service.buildKey({ organizationId: "org1", kind: "avatar", ext: "jpg", entityId: "usr9" }),
      ).toBe("org1/avatars/usr9.jpg");
    });
  });

  describe("publicUrl", () => {
    it("prepends the CDN base (trailing slash trimmed)", () => {
      expect(service.publicUrl("org1/branding/logo.png")).toBe(
        "https://cdn.staymanager.app/org1/branding/logo.png",
      );
    });
  });

  describe("presignUpload", () => {
    it("returns a PUT url with a Content-Type header and an ISO expiry", async () => {
      const res = await service.presignUpload({
        key: "org1/branding/logo.png",
        mimeType: "image/png",
        sizeBytes: 1000,
        public: true,
      });
      expect(res.method).toBe("PUT");
      expect(res.url).toBe("https://signed.example/object");
      expect(res.headers["Content-Type"]).toBe("image/png");
      expect(new Date(res.expiresAt).toString()).not.toBe("Invalid Date");
      expect(getSignedUrl).toHaveBeenCalledTimes(1);
    });
  });

  describe("presignDownload", () => {
    it("returns a url and an ISO expiry", async () => {
      const res = await service.presignDownload("org1/listings/l/documents/contract/x.pdf");
      expect(res.url).toBe("https://signed.example/object");
      expect(typeof res.expiresAt).toBe("string");
    });
  });
});

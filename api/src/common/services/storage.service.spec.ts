import { HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { BuildKeyInput, StorageService } from "./storage.service";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

const R2_ENV: Record<string, string> = {
  R2_ACCOUNT_ID: "acc123",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET_NAME: "pms-assets",
  R2_PUBLIC_URL: "https://cdn.staymanager.app/",
};

const MINIO_ENV: Record<string, string> = {
  R2_ENDPOINT: "http://minio:9000",
  R2_PRESIGN_ENDPOINT: "http://localhost:7004",
  R2_FORCE_PATH_STYLE: "true",
  R2_ACCESS_KEY_ID: "pms-dev",
  R2_SECRET_ACCESS_KEY: "pms-dev-secret",
  R2_BUCKET_NAME: "pms-assets",
  R2_PUBLIC_URL: "http://localhost:7004/pms-assets",
};

function makeService(values: Record<string, string>): StorageService {
  const config = { get: (k: string): string | undefined => values[k] } as unknown as ConfigService;
  return new StorageService(config);
}

function without(env: Record<string, string>, ...keys: string[]): Record<string, string> {
  const copy = { ...env };
  for (const key of keys) {
    delete copy[key];
  }
  return copy;
}

describe("StorageService", () => {
  let warn: jest.SpyInstance;
  let send: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    send = jest.spyOn(S3Client.prototype, "send");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("configuration", () => {
    it("is configured with R2 credentials (endpoint derived from the account id)", () => {
      expect(makeService(R2_ENV).isConfigured()).toBe(true);
      expect(warn).not.toHaveBeenCalled();
    });

    it("is configured with an explicit endpoint and no account id (MinIO)", () => {
      expect(makeService(MINIO_ENV).isConfigured()).toBe(true);
    });

    it.each([
      ["access key", without(R2_ENV, "R2_ACCESS_KEY_ID")],
      ["secret", without(R2_ENV, "R2_SECRET_ACCESS_KEY")],
      ["bucket", without(R2_ENV, "R2_BUCKET_NAME")],
      ["endpoint and account id", without(R2_ENV, "R2_ACCOUNT_ID")],
      ["everything", {}],
    ])("is not configured without the %s and warns once at startup", (_label, env) => {
      const service = makeService(env);
      expect(service.isConfigured()).toBe(false);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it("assertConfigured throws 503 STORAGE_NOT_CONFIGURED when not configured", () => {
      expect(() => makeService({}).assertConfigured()).toThrow(
        expect.objectContaining({
          status: 503,
          response: expect.objectContaining({ code: "STORAGE_NOT_CONFIGURED" }),
        }),
      );
      expect(() => makeService(R2_ENV).assertConfigured()).not.toThrow();
    });

    it("rejects presigning when not configured", async () => {
      const service = makeService({});
      await expect(
        service.presignUpload({ key: "k", mimeType: "image/png", sizeBytes: 1, public: true }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(service.presignDownload("k")).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });
  });

  describe("buildKey", () => {
    const service = (): StorageService => makeService(R2_ENV);

    it("builds a photo key with a uuid under the listing", () => {
      const key = service().buildKey({
        organizationId: "org1",
        kind: "photo",
        ext: "jpg",
        listingId: "lst1",
      });
      expect(key).toMatch(new RegExp(`^org1/listings/lst1/photos/${UUID}\\.jpg$`));
    });

    it("nests a document key under its documentKind", () => {
      const key = service().buildKey({
        organizationId: "org1",
        kind: "document",
        ext: "pdf",
        listingId: "lst1",
        documentKind: "contract",
      });
      expect(key).toMatch(new RegExp(`^org1/listings/lst1/documents/contract/${UUID}\\.pdf$`));
    });

    it("builds a unique logo key per upload", () => {
      const input: BuildKeyInput = { organizationId: "org1", kind: "logo", ext: "png" };
      const a = service().buildKey(input);
      expect(a).toMatch(new RegExp(`^org1/branding/logo-${UUID}\\.png$`));
      expect(service().buildKey(input)).not.toBe(a);
    });

    it("builds a unique login-image key", () => {
      expect(
        service().buildKey({ organizationId: "org1", kind: "login-image", ext: "webp" }),
      ).toMatch(new RegExp(`^org1/branding/login-${UUID}\\.webp$`));
    });

    it("builds an avatar key from entityId", () => {
      expect(
        service().buildKey({
          organizationId: "org1",
          kind: "avatar",
          ext: "jpg",
          entityId: "usr9",
        }),
      ).toMatch(new RegExp(`^org1/avatars/usr9-${UUID}\\.jpg$`));
    });

    it("uses the _user segment for an avatar without an organization", () => {
      expect(
        service().buildKey({ organizationId: null, kind: "avatar", ext: "png", entityId: "sys1" }),
      ).toMatch(new RegExp(`^_user/avatars/sys1-${UUID}\\.png$`));
    });

    it("refuses a non-avatar key without an organization", () => {
      expect(() =>
        service().buildKey({ organizationId: null, kind: "photo", ext: "jpg", listingId: "l" }),
      ).toThrow("needs an organization");
    });
  });

  describe("publicUrl", () => {
    it("prepends the CDN base (trailing slash trimmed)", () => {
      expect(makeService(R2_ENV).publicUrl("org1/branding/logo.png")).toBe(
        "https://cdn.staymanager.app/org1/branding/logo.png",
      );
    });

    it("keyFromPublicUrl inverts it and rejects external / missing URLs", () => {
      const s = makeService(R2_ENV);
      expect(s.keyFromPublicUrl(s.publicUrl("org1/branding/logo-x.png"))).toBe(
        "org1/branding/logo-x.png",
      );
      expect(s.keyFromPublicUrl("https://images.unsplash.com/photo-1")).toBeNull();
      expect(s.keyFromPublicUrl("https://cdn.staymanager.app.evil.com/org1/a.png")).toBeNull();
      expect(s.keyFromPublicUrl(null)).toBeNull();
    });
  });

  describe("presigning (real signer, fake credentials, no network)", () => {
    it("signs an R2 PUT on the account endpoint (virtual-hosted style)", async () => {
      const res = await makeService(R2_ENV).presignUpload({
        key: "org1/listings/l/photos/a.png",
        mimeType: "image/png",
        sizeBytes: 1000,
        public: true,
      });
      const url = new URL(res.url);
      expect(url.host).toBe("pms-assets.acc123.r2.cloudflarestorage.com");
      expect(url.pathname).toBe("/org1/listings/l/photos/a.png");
      expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
      // No SDK-computed body checksum: the browser PUT could never match it.
      expect([...url.searchParams.keys()].filter((k) => /checksum/i.test(k))).toEqual([]);
      expect(res.method).toBe("PUT");
      expect(res.headers).toEqual({ "Content-Type": "image/png" });
      expect(new Date(res.expiresAt).toString()).not.toBe("Invalid Date");
      expect(send).not.toHaveBeenCalled();
    });

    it("honours an explicit R2_ENDPOINT override", async () => {
      const res = await makeService({
        ...R2_ENV,
        R2_ENDPOINT: "https://s3.example.com",
      }).presignDownload("org1/listings/l/documents/contract/x.pdf");
      expect(new URL(res.url).host).toBe("pms-assets.s3.example.com");
    });

    it("signs MinIO URLs on the presign endpoint with path-style addressing", async () => {
      const service = makeService(MINIO_ENV);
      const upload = await service.presignUpload({
        key: "org1/listings/l/photos/a.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 1000,
        public: true,
      });
      const download = await service.presignDownload("org1/listings/l/documents/iban/x.pdf");
      for (const [raw, key] of [
        [upload.url, "org1/listings/l/photos/a.jpg"],
        [download.url, "org1/listings/l/documents/iban/x.pdf"],
      ]) {
        const url = new URL(raw);
        expect(url.origin).toBe("http://localhost:7004");
        expect(url.pathname).toBe(`/pms-assets/${key}`);
      }
    });

    it("falls back to R2_ENDPOINT for signing when no presign endpoint is set", async () => {
      const res = await makeService(without(MINIO_ENV, "R2_PRESIGN_ENDPOINT")).presignDownload(
        "org1/listings/l/documents/iban/x.pdf",
      );
      expect(new URL(res.url).origin).toBe("http://minio:9000");
    });
  });

  describe("headObject", () => {
    it("returns the stored content type and length", async () => {
      send.mockResolvedValue({ ContentType: "image/jpeg", ContentLength: 1234 });
      await expect(makeService(MINIO_ENV).headObject("org1/x.jpg")).resolves.toEqual({
        contentType: "image/jpeg",
        contentLength: 1234,
      });
      const command = send.mock.calls[0][0] as HeadObjectCommand;
      expect(command).toBeInstanceOf(HeadObjectCommand);
      expect(command.input).toEqual({ Bucket: "pms-assets", Key: "org1/x.jpg" });
    });

    it("returns null for a NotFound error", async () => {
      send.mockRejectedValue(Object.assign(new Error("not found"), { name: "NotFound" }));
      await expect(makeService(MINIO_ENV).headObject("missing")).resolves.toBeNull();
    });

    it("returns null for a bare 404 status", async () => {
      send.mockRejectedValue(
        Object.assign(new Error("UnknownError"), { $metadata: { httpStatusCode: 404 } }),
      );
      await expect(makeService(MINIO_ENV).headObject("missing")).resolves.toBeNull();
    });

    it("rethrows other errors", async () => {
      const denied = Object.assign(new Error("denied"), {
        name: "AccessDenied",
        $metadata: { httpStatusCode: 403 },
      });
      send.mockRejectedValue(denied);
      await expect(makeService(MINIO_ENV).headObject("x")).rejects.toBe(denied);
    });

    it("throws 503 when storage is not configured", async () => {
      await expect(makeService({}).headObject("x")).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe("deleteObject", () => {
    it("sends a DeleteObject for the key", async () => {
      send.mockResolvedValue({});
      await makeService(MINIO_ENV).deleteObject("org1/x.jpg");
      expect(send).toHaveBeenCalledTimes(1);
      expect((send.mock.calls[0][0] as { input: unknown }).input).toEqual({
        Bucket: "pms-assets",
        Key: "org1/x.jpg",
      });
    });

    it("swallows and logs storage errors", async () => {
      send.mockRejectedValue(new Error("boom"));
      await expect(makeService(MINIO_ENV).deleteObject("org1/x.jpg")).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("org1/x.jpg"));
    });

    it("is skipped with a warning when storage is not configured", async () => {
      const service = makeService({});
      warn.mockClear();
      await service.deleteObject("org1/x.jpg");
      expect(send).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
    });
  });
});

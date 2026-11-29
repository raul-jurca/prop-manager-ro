import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AccessTokenPayload } from "../auth/auth.types";
import { StorageService } from "../../common/services/storage.service";
import { FilesRepository } from "./files.repository";
import { CommitDto } from "./dto/commit.dto";
import { PresignUploadDto } from "./dto/presign-upload.dto";
import { FilesService } from "./files.service";

function makeUser(overrides: Partial<AccessTokenPayload> = {}): AccessTokenPayload {
  return {
    sub: "usr1",
    email: "a@b.ro",
    role: "AGENT",
    organization_id: "org1",
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
    ...overrides,
  };
}

function makeStorage(): jest.Mocked<StorageService> {
  return {
    assertConfigured: jest.fn(),
    buildKey: jest.fn().mockReturnValue("org1/listings/lst1/photos/uuid.jpg"),
    presignUpload: jest.fn().mockResolvedValue({
      url: "https://signed/put",
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      expiresAt: "2026-07-09T00:05:00.000Z",
    }),
    presignDownload: jest.fn().mockResolvedValue({
      url: "https://signed/get",
      expiresAt: "2026-07-09T00:05:00.000Z",
    }),
    publicUrl: jest.fn().mockReturnValue("https://cdn/org1/listings/lst1/photos/uuid.jpg"),
  } as unknown as jest.Mocked<StorageService>;
}

function makeRepo(): jest.Mocked<FilesRepository> {
  return {
    findListing: jest.fn(),
    countListingPhotos: jest.fn(),
    createListingPhoto: jest.fn(),
    upsertListingDocument: jest.fn(),
    updateBrandingLogo: jest.fn(),
    findUser: jest.fn(),
    updateUserAvatar: jest.fn(),
  } as unknown as jest.Mocked<FilesRepository>;
}

function uploadDto(overrides: Partial<PresignUploadDto> = {}): PresignUploadDto {
  return {
    kind: "photo",
    mimeType: "image/jpeg",
    sizeBytes: 1000,
    fileName: "a.jpg",
    listingId: "lst1",
    ...overrides,
  };
}

describe("FilesService", () => {
  let storage: jest.Mocked<StorageService>;
  let repo: jest.Mocked<FilesRepository>;
  let service: FilesService;

  beforeEach(() => {
    storage = makeStorage();
    repo = makeRepo();
    service = new FilesService(storage, repo);
  });

  describe("storage not configured", () => {
    let notConfigured: unknown;

    beforeEach(() => {
      // Capture the exact error the real guard throws when storage is off.
      jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
      const unconfigured = new StorageService({ get: () => undefined } as unknown as ConfigService);
      try {
        unconfigured.assertConfigured();
      } catch (err) {
        notConfigured = err;
      }
      expect(notConfigured).toBeInstanceOf(ServiceUnavailableException);
      storage.assertConfigured.mockImplementation(() => {
        throw notConfigured;
      });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it("presignUpload answers 503 before validating or signing", async () => {
      await expect(service.presignUpload(makeUser(), "org1", uploadDto())).rejects.toBe(
        notConfigured,
      );
      expect(storage.presignUpload).not.toHaveBeenCalled();
    });

    it("presignDownload answers 503", async () => {
      await expect(
        service.presignDownload("org1", { key: "org1/listings/l/documents/contract/x.pdf" }),
      ).rejects.toBe(notConfigured);
      expect(storage.presignDownload).not.toHaveBeenCalled();
    });

    it("commit answers 503 before touching the database", async () => {
      await expect(
        service.commit(makeUser(), "org1", {
          key: "org1/listings/lst1/photos/uuid.jpg",
          entity: "listing-photo",
          entityId: "lst1",
        }),
      ).rejects.toBe(notConfigured);
      expect(repo.findListing).not.toHaveBeenCalled();
    });
  });

  describe("presignUpload", () => {
    it("accepts a valid photo and returns key, PUT method, and publicUrl", async () => {
      const res = await service.presignUpload(makeUser(), "org1", uploadDto());
      expect(res.key).toBe("org1/listings/lst1/photos/uuid.jpg");
      expect(res.method).toBe("PUT");
      expect(res.publicUrl).toBe("https://cdn/org1/listings/lst1/photos/uuid.jpg");
      expect(storage.presignUpload).toHaveBeenCalledWith(
        expect.objectContaining({ public: true, mimeType: "image/jpeg" }),
      );
    });

    it("rejects a MIME not allowed for the kind (400, field=mimeType)", async () => {
      await expect(
        service.presignUpload(makeUser(), "org1", uploadDto({ mimeType: "image/gif" })),
      ).rejects.toMatchObject({
        response: {
          code: "VALIDATION_ERROR",
          errors: expect.arrayContaining([expect.objectContaining({ field: "mimeType" })]),
        },
      });
    });

    it("rejects an oversize photo (>10MB)", async () => {
      await expect(
        service.presignUpload(makeUser(), "org1", uploadDto({ sizeBytes: 11 * 1024 * 1024 })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects a document without documentKind (400, field=documentKind)", async () => {
      await expect(
        service.presignUpload(
          makeUser(),
          "org1",
          uploadDto({ kind: "document", mimeType: "application/pdf", documentKind: undefined }),
        ),
      ).rejects.toMatchObject({
        response: {
          errors: expect.arrayContaining([expect.objectContaining({ field: "documentKind" })]),
        },
      });
    });

    it("omits publicUrl for a private document", async () => {
      const res = await service.presignUpload(
        makeUser(),
        "org1",
        uploadDto({
          kind: "document",
          mimeType: "application/pdf",
          documentKind: "contract",
          listingId: "lst1",
        }),
      );
      expect(res.publicUrl).toBeUndefined();
      expect(storage.presignUpload).toHaveBeenCalledWith(
        expect.objectContaining({ public: false }),
      );
    });

    it("defaults the avatar entityId to the caller when omitted", async () => {
      await service.presignUpload(
        makeUser(),
        "org1",
        uploadDto({ kind: "avatar", mimeType: "image/png", listingId: undefined }),
      );
      expect(storage.buildKey).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "avatar", entityId: "usr1", ext: "png" }),
      );
    });
  });

  describe("presignDownload", () => {
    it("rejects a non-document key (400)", async () => {
      await expect(
        service.presignDownload("org1", { key: "org1/branding/logo.png" }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects a document key from another org (403)", async () => {
      await expect(
        service.presignDownload("org1", { key: "org2/listings/l/documents/contract/x.pdf" }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it("presigns a valid in-tenant document key", async () => {
      const res = await service.presignDownload("org1", {
        key: "org1/listings/l/documents/contract/x.pdf",
      });
      expect(res.url).toBe("https://signed/get");
    });
  });

  describe("commit", () => {
    it("listing-photo: writes a ListingPhoto row and returns the public url", async () => {
      repo.findListing.mockResolvedValue({ id: "lst1" });
      repo.countListingPhotos.mockResolvedValue(3);
      const dto: CommitDto = {
        key: "org1/listings/lst1/photos/uuid.jpg",
        entity: "listing-photo",
        entityId: "lst1",
        meta: { position: 2, caption: "Living room" },
      };
      const res = await service.commit(makeUser(), "org1", dto);
      expect(repo.createListingPhoto).toHaveBeenCalledWith(
        expect.objectContaining({ listing_id: "lst1", position: 2, caption: "Living room" }),
      );
      expect(res).toEqual({ key: dto.key, url: "https://cdn/org1/listings/lst1/photos/uuid.jpg" });
    });

    it("listing-photo: 404 when the listing is not in the tenant", async () => {
      repo.findListing.mockResolvedValue(null);
      await expect(
        service.commit(makeUser(), "org1", {
          key: "k",
          entity: "listing-photo",
          entityId: "lstX",
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("listing-photo: rejects when the listing already has 50 photos", async () => {
      repo.findListing.mockResolvedValue({ id: "lst1" });
      repo.countListingPhotos.mockResolvedValue(50);
      await expect(
        service.commit(makeUser(), "org1", {
          key: "k",
          entity: "listing-photo",
          entityId: "lst1",
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("listing-document: upserts from meta and returns a presigned download url", async () => {
      repo.findListing.mockResolvedValue({ id: "lst1" });
      const res = await service.commit(makeUser(), "org1", {
        key: "org1/listings/lst1/documents/contract/x.pdf",
        entity: "listing-document",
        entityId: "lst1",
        meta: { kind: "contract", fileName: "c.pdf", mimeType: "application/pdf", sizeBytes: 1000 },
      });
      expect(repo.upsertListingDocument).toHaveBeenCalledWith(
        expect.objectContaining({ listing_id: "lst1", kind: "contract", sizeBytes: 1000 }),
      );
      expect(res.url).toBe("https://signed/get");
    });

    it("listing-document: rejects an invalid document kind in meta (400)", async () => {
      repo.findListing.mockResolvedValue({ id: "lst1" });
      await expect(
        service.commit(makeUser(), "org1", {
          key: "k",
          entity: "listing-document",
          entityId: "lst1",
          meta: { kind: "bogus", fileName: "c.pdf", mimeType: "application/pdf", sizeBytes: 10 },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("branding-logo: updates the branding row and returns { key, url }", async () => {
      repo.updateBrandingLogo.mockResolvedValue({ count: 1 });
      const res = await service.commit(makeUser({ role: "ORG_ADMIN" }), "org1", {
        key: "org1/branding/logo.png",
        entity: "branding-logo",
        entityId: "org1",
      });
      expect(repo.updateBrandingLogo).toHaveBeenCalledWith("org1", expect.any(String));
      expect(res.key).toBe("org1/branding/logo.png");
    });

    it("branding-logo: 404 when the branding row does not exist", async () => {
      repo.updateBrandingLogo.mockResolvedValue({ count: 0 });
      await expect(
        service.commit(makeUser({ role: "ORG_ADMIN" }), "org1", {
          key: "org1/branding/logo.png",
          entity: "branding-logo",
          entityId: "org1",
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("avatar: a user may set their own avatar", async () => {
      repo.findUser.mockResolvedValue({ id: "usr1", organization_id: "org1" });
      const res = await service.commit(makeUser(), "org1", {
        key: "org1/avatars/usr1.png",
        entity: "avatar",
        entityId: "usr1",
      });
      expect(repo.updateUserAvatar).toHaveBeenCalledWith("usr1", expect.any(String));
      expect(res.key).toBe("org1/avatars/usr1.png");
    });

    it("avatar: forbids setting another user's avatar without privilege (403)", async () => {
      repo.findUser.mockResolvedValue({ id: "usr2", organization_id: "org1" });
      await expect(
        service.commit(makeUser(), "org1", {
          key: "org1/avatars/usr2.png",
          entity: "avatar",
          entityId: "usr2",
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it("avatar: an ORG_ADMIN may set another same-org user's avatar", async () => {
      repo.findUser.mockResolvedValue({ id: "usr2", organization_id: "org1" });
      const res = await service.commit(makeUser({ role: "ORG_ADMIN" }), "org1", {
        key: "org1/avatars/usr2.png",
        entity: "avatar",
        entityId: "usr2",
      });
      expect(repo.updateUserAvatar).toHaveBeenCalledWith("usr2", expect.any(String));
      expect(res.key).toBe("org1/avatars/usr2.png");
    });
  });
});

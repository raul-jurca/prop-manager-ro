import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { AccessTokenPayload } from "../auth/auth.types";
import { StorageService } from "../../common/services/storage.service";
import { FilesRepository } from "./files.repository";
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
  } as PresignUploadDto;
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
});

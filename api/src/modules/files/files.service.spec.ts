import {
  BadRequestException,
  ForbiddenException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AccessTokenPayload } from "../auth/auth.types";
import { StorageService } from "../../common/services/storage.service";
import { FilesRepository, MAX_PHOTOS_PER_LISTING } from "./files.repository";
import { CommitDto } from "./dto/commit.dto";
import { PresignUploadDto } from "./dto/presign-upload.dto";
import { FilesService } from "./files.service";

const U1 = "0b3c1f9e-8d2a-4c47-9f3e-1a2b3c4d5e6f";
const U2 = "9e8d7c6b-5a49-4382-a716-f5e4d3c2b1a0";
const CDN = "https://cdn";

const PHOTO_KEY = `org1/listings/lst1/photos/${U1}.jpg`;
const DOC_KEY = `org1/listings/lst1/documents/contract/${U1}.pdf`;
const LOGO_KEY = `org1/branding/logo-${U1}.png`;
const LOGIN_KEY = `org1/branding/login-${U1}.jpg`;
const AVATAR_KEY = `org1/avatars/usr1-${U1}.jpg`;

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

const admin = () => makeUser({ sub: "adm1", role: "ORG_ADMIN" });
const sysadmin = () =>
  makeUser({ sub: "sys1", role: "SYSTEM_ADMINISTRATOR", organization_id: null });

function makeStorage(): jest.Mocked<StorageService> {
  return {
    assertConfigured: jest.fn(),
    buildKey: jest.fn().mockReturnValue(PHOTO_KEY),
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
    publicUrl: jest.fn((key: string) => `${CDN}/${key}`),
    keyFromPublicUrl: jest.fn((url: string | null) =>
      url?.startsWith(`${CDN}/`) ? url.slice(CDN.length + 1) : null,
    ),
    headObject: jest.fn().mockResolvedValue({ contentType: "image/jpeg", contentLength: 1000 }),
    deleteObject: jest.fn().mockResolvedValue(undefined),
  } as unknown as jest.Mocked<StorageService>;
}

function makeRepo(): jest.Mocked<FilesRepository> {
  return {
    findListingForEdit: jest.fn().mockResolvedValue({
      status: "IN_PROGRESS",
      assigned_agent_id: "usr1",
    }),
    createListingPhotoAtEnd: jest
      .fn()
      .mockResolvedValue({ kind: "ok", url: `${CDN}/${PHOTO_KEY}` }),
    upsertListingDocument: jest.fn().mockResolvedValue({ kind: "ok", previousKey: null }),
    updateBrandingImage: jest.fn().mockResolvedValue({ previousUrl: null }),
    findAvatarTarget: jest
      .fn()
      .mockResolvedValue({ id: "usr1", organization_id: "org1", avatarUrl: null }),
    updateUserAvatar: jest.fn().mockResolvedValue({ previousUrl: null }),
    // null = nothing committed with that key yet (the presignDownload tests override it).
    findDocumentByKey: jest.fn().mockResolvedValue(null),
    findPhotoUrlByKey: jest.fn().mockResolvedValue(null),
    findBrandingImage: jest.fn().mockResolvedValue(null),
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

function photoCommit(overrides: Partial<CommitDto> = {}): CommitDto {
  return { key: PHOTO_KEY, entity: "listing-photo", entityId: "lst1", ...overrides };
}

function docCommit(overrides: Partial<CommitDto> = {}): CommitDto {
  return {
    key: DOC_KEY,
    entity: "listing-document",
    entityId: "lst1",
    meta: { kind: "contract", fileName: "contract.pdf", mimeType: "x/y", sizeBytes: 1 },
    ...overrides,
  };
}

/** The `errors[].field` of a rejected 400, for asserting which input was blamed. */
async function rejectedFields(p: Promise<unknown>): Promise<string[]> {
  const err: unknown = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(BadRequestException);
  const body = (err as BadRequestException).getResponse() as {
    errors?: { field: string }[];
  };
  return (body.errors ?? []).map((e) => e.field);
}

async function rejectedCode(p: Promise<unknown>): Promise<string> {
  const err: unknown = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  return ((err as BadRequestException).getResponse() as { code: string }).code;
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
      expect(repo.findListingForEdit).not.toHaveBeenCalled();
    });

    it("presignDownload answers 503 before the DB lookup", async () => {
      await expect(service.presignDownload(makeUser(), { key: DOC_KEY })).rejects.toBe(
        notConfigured,
      );
      expect(repo.findDocumentByKey).not.toHaveBeenCalled();
    });

    it("commit answers 503 before touching the database", async () => {
      await expect(service.commit(makeUser(), "org1", photoCommit())).rejects.toBe(notConfigured);
      expect(repo.findListingForEdit).not.toHaveBeenCalled();
    });
  });

  describe("presignUpload", () => {
    it("signs a photo for the assigned agent and returns key, PUT and publicUrl", async () => {
      const res = await service.presignUpload(makeUser(), "org1", uploadDto());
      expect(repo.findListingForEdit).toHaveBeenCalledWith("lst1");
      expect(storage.buildKey).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: "org1", kind: "photo", listingId: "lst1" }),
      );
      expect(res).toMatchObject({
        key: PHOTO_KEY,
        method: "PUT",
        publicUrl: `${CDN}/${PHOTO_KEY}`,
      });
    });

    it("rejects a MIME not allowed for the kind and an oversize file (400, fields)", async () => {
      const fields = await rejectedFields(
        service.presignUpload(
          makeUser(),
          "org1",
          uploadDto({ mimeType: "application/pdf", sizeBytes: 11 * 1024 * 1024 }),
        ),
      );
      expect(fields).toEqual(["mimeType", "sizeBytes"]);
    });

    it("rejects a document without documentKind (400, field=documentKind)", async () => {
      const fields = await rejectedFields(
        service.presignUpload(
          makeUser(),
          "org1",
          uploadDto({ kind: "document", mimeType: "application/pdf" }),
        ),
      );
      expect(fields).toEqual(["documentKind"]);
    });

    it("omits publicUrl for a private document", async () => {
      const res = await service.presignUpload(
        makeUser(),
        "org1",
        uploadDto({ kind: "document", mimeType: "application/pdf", documentKind: "contract" }),
      );
      expect(res.publicUrl).toBeUndefined();
    });

    it("404 for a listing outside the tenant", async () => {
      repo.findListingForEdit.mockResolvedValueOnce(null);
      await expect(service.presignUpload(makeUser(), "org1", uploadDto())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(storage.presignUpload).not.toHaveBeenCalled();
    });

    it.each([
      ["an unassigned agent", makeUser({ sub: "other" }), "IN_PROGRESS"],
      ["the agent on a locked listing", makeUser(), "APPROVED"],
      ["an OWNER", makeUser({ role: "OWNER" }), "IN_PROGRESS"],
      ["a PUBLISHING_MANAGER", makeUser({ role: "PUBLISHING_MANAGER" }), "IN_PROGRESS"],
    ])("403 on a photo for %s", async (_label, user, status) => {
      repo.findListingForEdit.mockResolvedValueOnce({
        status: status as "IN_PROGRESS",
        assigned_agent_id: "usr1",
      });
      await expect(service.presignUpload(user, "org1", uploadDto())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(storage.presignUpload).not.toHaveBeenCalled();
    });

    it("logo: 403 for an AGENT, signed for an ORG_ADMIN", async () => {
      const logo = uploadDto({ kind: "logo", mimeType: "image/png", listingId: undefined });
      await expect(service.presignUpload(makeUser(), "org1", logo)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.presignUpload(admin(), "org1", logo)).resolves.toBeDefined();
      expect(storage.buildKey).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: "org1", kind: "logo" }),
      );
    });

    it("requires an organization for everything but avatars (sysadmin without one → 400)", async () => {
      await expect(service.presignUpload(sysadmin(), null, uploadDto())).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("avatar: defaults to the caller and keys it under the target user's org", async () => {
      await service.presignUpload(makeUser(), "org1", uploadDto({ kind: "avatar" }));
      expect(repo.findAvatarTarget).toHaveBeenCalledWith("usr1");
      expect(storage.buildKey).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: "org1", kind: "avatar", entityId: "usr1" }),
      );
    });

    it("avatar: an org-less sysadmin gets a `_user` key (organizationId null)", async () => {
      repo.findAvatarTarget.mockResolvedValueOnce({
        id: "sys1",
        organization_id: null,
        avatarUrl: null,
      });
      await service.presignUpload(sysadmin(), null, uploadDto({ kind: "avatar" }));
      expect(storage.buildKey).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: null, kind: "avatar", entityId: "sys1" }),
      );
    });

    it("avatar: 403 for a same-org non-admin, 404 for another org's user", async () => {
      repo.findAvatarTarget.mockResolvedValueOnce({
        id: "usr2",
        organization_id: "org1",
        avatarUrl: null,
      });
      await expect(
        service.presignUpload(makeUser(), "org1", uploadDto({ kind: "avatar", entityId: "usr2" })),
      ).rejects.toBeInstanceOf(ForbiddenException);
      repo.findAvatarTarget.mockResolvedValueOnce({
        id: "usr3",
        organization_id: "org2",
        avatarUrl: null,
      });
      await expect(
        service.presignUpload(admin(), "org1", uploadDto({ kind: "avatar", entityId: "usr3" })),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("presignDownload", () => {
    beforeEach(() => {
      repo.findDocumentByKey.mockResolvedValue({ id: "doc1", ownerId: "own1" });
    });

    it("signs a committed document after checking the object exists", async () => {
      const res = await service.presignDownload(admin(), { key: DOC_KEY });
      expect(repo.findDocumentByKey).toHaveBeenCalledWith(DOC_KEY);
      expect(storage.headObject).toHaveBeenCalledWith(DOC_KEY);
      expect(res).toEqual({ url: "https://signed/get", expiresAt: "2026-07-09T00:05:00.000Z" });
      // Non-enumerable id for the file.download audit row.
      expect((res as unknown as { id: string }).id).toBe("doc1");
    });

    it("404 for an unknown key (or another org's — the lookup is tenant scoped)", async () => {
      repo.findDocumentByKey.mockResolvedValueOnce(null);
      await expect(service.presignDownload(admin(), { key: "x" })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it("404 for an OWNER of another property, ok for the owning OWNER", async () => {
      await expect(
        service.presignDownload(makeUser({ sub: "own2", role: "OWNER" }), { key: DOC_KEY }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.presignDownload(makeUser({ sub: "own1", role: "OWNER" }), { key: DOC_KEY }),
      ).resolves.toBeDefined();
    });

    it("404 FILE_NOT_FOUND when the object is missing from storage", async () => {
      storage.headObject.mockResolvedValueOnce(null);
      await expect(rejectedCode(service.presignDownload(admin(), { key: DOC_KEY }))).resolves.toBe(
        "FILE_NOT_FOUND",
      );
      expect(storage.presignDownload).not.toHaveBeenCalled();
    });
  });

  describe("commit — key ownership", () => {
    it.each([
      ["another org's key", `org2/listings/lst1/photos/${U1}.jpg`],
      ["another listing's key", `org1/listings/lst2/photos/${U1}.jpg`],
      ["a key of the wrong kind", DOC_KEY],
      ["an unparseable key", "org1/photo/lst1-1.jpg"],
    ])("listing-photo rejects %s (400, field key)", async (_label, key) => {
      const fields = await rejectedFields(service.commit(makeUser(), "org1", photoCommit({ key })));
      expect(fields).toEqual(["key"]);
      expect(storage.headObject).not.toHaveBeenCalled();
      expect(repo.createListingPhotoAtEnd).not.toHaveBeenCalled();
    });

    it("listing-document rejects a key whose document kind differs from meta.kind", async () => {
      const fields = await rejectedFields(
        service.commit(
          makeUser(),
          "org1",
          docCommit({ key: `org1/listings/lst1/documents/iban/${U1}.pdf` }),
        ),
      );
      expect(fields).toEqual(["key"]);
    });

    it("listing-photo applies the edit policy (unassigned agent 403) and tenant (404)", async () => {
      await expect(
        service.commit(makeUser({ sub: "other" }), "org1", photoCommit()),
      ).rejects.toBeInstanceOf(ForbiddenException);
      repo.findListingForEdit.mockResolvedValueOnce(null);
      await expect(service.commit(makeUser(), "org1", photoCommit())).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe("commit — object verification", () => {
    it("400 FILE_NOT_UPLOADED when nothing was uploaded", async () => {
      storage.headObject.mockResolvedValueOnce(null);
      await expect(rejectedCode(service.commit(makeUser(), "org1", photoCommit()))).resolves.toBe(
        "FILE_NOT_UPLOADED",
      );
      expect(repo.createListingPhotoAtEnd).not.toHaveBeenCalled();
    });

    it("wrong real MIME → 400 field mimeType and the object is deleted", async () => {
      storage.headObject.mockResolvedValueOnce({
        contentType: "application/pdf",
        contentLength: 1000,
      });
      const fields = await rejectedFields(service.commit(makeUser(), "org1", photoCommit()));
      expect(fields).toEqual(["mimeType"]);
      expect(storage.deleteObject).toHaveBeenCalledWith(PHOTO_KEY);
      expect(repo.createListingPhotoAtEnd).not.toHaveBeenCalled();
    });

    it("oversize object → 400 field sizeBytes and the object is deleted", async () => {
      storage.headObject.mockResolvedValueOnce({
        contentType: "image/jpeg",
        contentLength: 10 * 1024 * 1024 + 1,
      });
      const fields = await rejectedFields(service.commit(makeUser(), "org1", photoCommit()));
      expect(fields).toEqual(["sizeBytes"]);
      expect(storage.deleteObject).toHaveBeenCalledWith(PHOTO_KEY);
    });

    it("accepts a Content-Type with parameters / other casing", async () => {
      storage.headObject.mockResolvedValueOnce({
        contentType: "IMAGE/JPEG; charset=binary",
        contentLength: 1000,
      });
      await expect(service.commit(makeUser(), "org1", photoCommit())).resolves.toBeDefined();
    });
  });

  describe("commit — writes", () => {
    it("listing-photo: appends server-side (meta.position ignored) and returns the url", async () => {
      const res = await service.commit(
        makeUser(),
        "org1",
        photoCommit({ meta: { position: 7, caption: "Hall", width: 800, height: 1.5 } }),
      );
      expect(repo.createListingPhotoAtEnd).toHaveBeenCalledWith({
        organizationId: "org1",
        listingId: "lst1",
        r2Key: PHOTO_KEY,
        url: `${CDN}/${PHOTO_KEY}`,
        caption: "Hall",
        width: 800,
        height: null,
      });
      expect(res).toEqual({ key: PHOTO_KEY, url: `${CDN}/${PHOTO_KEY}` });
    });

    it("listing-photo: a repeat commit of a live key returns its url without re-verifying", async () => {
      repo.findPhotoUrlByKey.mockResolvedValueOnce("https://cdn/original");
      const res = await service.commit(makeUser(), "org1", photoCommit());
      expect(res.url).toBe("https://cdn/original");
      expect(storage.headObject).not.toHaveBeenCalled();
      expect(storage.deleteObject).not.toHaveBeenCalled();
      expect(repo.createListingPhotoAtEnd).not.toHaveBeenCalled();
    });

    it("listing-document: a repeat commit of the live key keeps the object", async () => {
      repo.findDocumentByKey.mockResolvedValueOnce({ id: "doc1", ownerId: "own1" });
      const res = await service.commit(makeUser(), "org1", docCommit());
      expect(res).toEqual({ key: DOC_KEY, url: "https://signed/get" });
      expect(storage.headObject).not.toHaveBeenCalled();
      expect(repo.upsertListingDocument).not.toHaveBeenCalled();
    });

    it("branding-logo: a repeat commit of the live logo is a no-op", async () => {
      repo.findBrandingImage.mockResolvedValueOnce(`${CDN}/${LOGO_KEY}`);
      await service.commit(admin(), "org1", {
        key: LOGO_KEY,
        entity: "branding-logo",
        entityId: "org1",
      });
      expect(storage.headObject).not.toHaveBeenCalled();
      expect(repo.updateBrandingImage).not.toHaveBeenCalled();
    });

    it(`listing-photo: 400 at the ${MAX_PHOTOS_PER_LISTING}-photo limit`, async () => {
      repo.createListingPhotoAtEnd.mockResolvedValueOnce({ kind: "limit" });
      const fields = await rejectedFields(service.commit(makeUser(), "org1", photoCommit()));
      expect(fields).toEqual(["entityId"]);
    });

    it("listing-document: stores the real type / size and deletes the replaced object", async () => {
      storage.headObject.mockResolvedValueOnce({
        contentType: "application/pdf",
        contentLength: 2048,
      });
      const previousKey = `org1/listings/lst1/documents/contract/${U2}.pdf`;
      repo.upsertListingDocument.mockResolvedValueOnce({ kind: "ok", previousKey });
      const res = await service.commit(makeUser(), "org1", docCommit());
      expect(repo.upsertListingDocument).toHaveBeenCalledWith({
        organizationId: "org1",
        listingId: "lst1",
        kind: "contract",
        r2Key: DOC_KEY,
        fileName: "contract.pdf",
        mimeType: "application/pdf",
        sizeBytes: 2048,
      });
      expect(storage.deleteObject).toHaveBeenCalledWith(previousKey);
      expect(res).toEqual({ key: DOC_KEY, url: "https://signed/get" });
    });

    it("listing-document: never deletes a seeded (unparseable) or identical previous key", async () => {
      storage.headObject.mockResolvedValue({ contentType: "application/pdf", contentLength: 10 });
      repo.upsertListingDocument.mockResolvedValueOnce({
        kind: "ok",
        previousKey: "org1/listings/lst1/documents/contract/seed.pdf",
      });
      await service.commit(makeUser(), "org1", docCommit());
      repo.upsertListingDocument.mockResolvedValueOnce({
        kind: "ok",
        previousKey: DOC_KEY,
      });
      await service.commit(makeUser(), "org1", docCommit());
      expect(storage.deleteObject).not.toHaveBeenCalled();
    });

    it("listing-document: 400 for invalid meta", async () => {
      const fields = await rejectedFields(
        service.commit(makeUser(), "org1", docCommit({ meta: { kind: "nope", fileName: "a" } })),
      );
      expect(fields).toEqual(["meta"]);
    });

    it("branding-logo: ORG_ADMIN updates logoUrl and the previous logo object is deleted", async () => {
      storage.headObject.mockResolvedValueOnce({ contentType: "image/png", contentLength: 10 });
      const previous = `org1/branding/logo-${U2}.png`;
      repo.updateBrandingImage.mockResolvedValueOnce({ previousUrl: `${CDN}/${previous}` });
      const res = await service.commit(admin(), "org1", {
        key: LOGO_KEY,
        entity: "branding-logo",
        entityId: "org1",
      });
      expect(repo.updateBrandingImage).toHaveBeenCalledWith(
        "org1",
        "logoUrl",
        `${CDN}/${LOGO_KEY}`,
      );
      expect(storage.deleteObject).toHaveBeenCalledWith(previous);
      expect(res).toEqual({ key: LOGO_KEY, url: `${CDN}/${LOGO_KEY}` });
    });

    it("branding-logo: an external previous URL is left alone", async () => {
      storage.headObject.mockResolvedValueOnce({ contentType: "image/png", contentLength: 10 });
      repo.updateBrandingImage.mockResolvedValueOnce({ previousUrl: "https://unsplash/x.png" });
      await service.commit(admin(), "org1", {
        key: LOGO_KEY,
        entity: "branding-logo",
        entityId: "org1",
      });
      expect(storage.deleteObject).not.toHaveBeenCalled();
    });

    it("branding-logo: 403 for an AGENT, 400 when entityId is not the org, 404 without branding", async () => {
      const dto: CommitDto = { key: LOGO_KEY, entity: "branding-logo", entityId: "org1" };
      await expect(service.commit(makeUser(), "org1", dto)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(
        await rejectedFields(service.commit(admin(), "org1", { ...dto, entityId: "org2" })),
      ).toEqual(["entityId"]);
      storage.headObject.mockResolvedValueOnce({ contentType: "image/png", contentLength: 10 });
      repo.updateBrandingImage.mockResolvedValueOnce(undefined);
      await expect(service.commit(admin(), "org1", dto)).rejects.toBeInstanceOf(NotFoundException);
    });

    it("branding-login-image: updates loginImageUrl; a logo key is rejected", async () => {
      await service.commit(admin(), "org1", {
        key: LOGIN_KEY,
        entity: "branding-login-image",
        entityId: "org1",
      });
      expect(repo.updateBrandingImage).toHaveBeenCalledWith(
        "org1",
        "loginImageUrl",
        `${CDN}/${LOGIN_KEY}`,
      );
      expect(
        await rejectedFields(
          service.commit(admin(), "org1", {
            key: LOGO_KEY,
            entity: "branding-login-image",
            entityId: "org1",
          }),
        ),
      ).toEqual(["key"]);
    });

    it("avatar: self sets it and the previous avatar object is deleted", async () => {
      const previous = `org1/avatars/usr1-${U2}.jpg`;
      repo.updateUserAvatar.mockResolvedValueOnce({ previousUrl: `${CDN}/${previous}` });
      const res = await service.commit(makeUser(), "org1", {
        key: AVATAR_KEY,
        entity: "avatar",
        entityId: "usr1",
      });
      expect(repo.updateUserAvatar).toHaveBeenCalledWith("usr1", `${CDN}/${AVATAR_KEY}`);
      expect(storage.deleteObject).toHaveBeenCalledWith(previous);
      expect(res.url).toBe(`${CDN}/${AVATAR_KEY}`);
    });

    it("avatar: re-committing the live key is a no-op (no verify, no write, no delete)", async () => {
      repo.findAvatarTarget.mockResolvedValueOnce({
        id: "usr1",
        organization_id: "org1",
        avatarUrl: `${CDN}/${AVATAR_KEY}`,
      });
      await service.commit(makeUser(), "org1", {
        key: AVATAR_KEY,
        entity: "avatar",
        entityId: "usr1",
      });
      expect(storage.headObject).not.toHaveBeenCalled();
      expect(repo.updateUserAvatar).not.toHaveBeenCalled();
      expect(storage.deleteObject).not.toHaveBeenCalled();
    });

    it("avatar: an org-less sysadmin commits a `_user` key without an organization", async () => {
      repo.findAvatarTarget.mockResolvedValueOnce({
        id: "sys1",
        organization_id: null,
        avatarUrl: null,
      });
      const key = `_user/avatars/sys1-${U1}.jpg`;
      await service.commit(sysadmin(), null, { key, entity: "avatar", entityId: "sys1" });
      expect(repo.updateUserAvatar).toHaveBeenCalledWith("sys1", `${CDN}/${key}`);
    });

    it("avatar: rejects another user's key and another org segment (400 key)", async () => {
      expect(
        await rejectedFields(
          service.commit(makeUser(), "org1", {
            key: `org1/avatars/usr2-${U1}.jpg`,
            entity: "avatar",
            entityId: "usr1",
          }),
        ),
      ).toEqual(["key"]);
      expect(
        await rejectedFields(
          service.commit(makeUser(), "org1", {
            key: `_user/avatars/usr1-${U1}.jpg`,
            entity: "avatar",
            entityId: "usr1",
          }),
        ),
      ).toEqual(["key"]);
    });

    it("avatar: an ORG_ADMIN may set a same-org user's avatar; others 403", async () => {
      const key = `org1/avatars/usr2-${U1}.jpg`;
      const dto: CommitDto = { key, entity: "avatar", entityId: "usr2" };
      repo.findAvatarTarget.mockResolvedValue({
        id: "usr2",
        organization_id: "org1",
        avatarUrl: null,
      });
      await expect(service.commit(admin(), "org1", dto)).resolves.toBeDefined();
      await expect(service.commit(makeUser(), "org1", dto)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it("non-avatar entities require an organization (sysadmin without one → 400)", async () => {
      await expect(service.commit(sysadmin(), null, photoCommit())).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});

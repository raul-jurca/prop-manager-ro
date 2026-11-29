import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { NextFunction, Request, Response } from "express";
import request from "supertest";
import { StorageService } from "../src/common/services/storage.service";
import { HttpExceptionFilter } from "../src/common/filters/http-exception.filter";
import { TenantInterceptor } from "../src/common/interceptors/tenant.interceptor";
import { FilesController } from "../src/modules/files/files.controller";
import { FilesRepository } from "../src/modules/files/files.repository";
import { FilesService } from "../src/modules/files/files.service";

const storageMock = {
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
};

const repoMock = {
  findListing: jest.fn().mockResolvedValue({ id: "lst1" }),
  countListingPhotos: jest.fn().mockResolvedValue(0),
  createListingPhoto: jest.fn().mockResolvedValue({ id: "photo1" }),
  upsertListingDocument: jest.fn().mockResolvedValue("doc1"),
  updateBrandingLogo: jest.fn().mockResolvedValue({ count: 1 }),
  findUser: jest.fn().mockResolvedValue({ id: "usr1", organization_id: "org1" }),
  updateUserAvatar: jest.fn().mockResolvedValue({ id: "usr1" }),
};

describe("Files (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [FilesController],
      providers: [
        FilesService,
        Reflector,
        { provide: StorageService, useValue: storageMock },
        { provide: FilesRepository, useValue: repoMock },
        { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    // Simulate the authenticated user the JwtAccessGuard would attach in the full app.
    app.use((req: Request & { user?: unknown }, _res: Response, next: NextFunction) => {
      req.user = {
        sub: "usr1",
        email: "a@b.ro",
        role: "AGENT",
        organization_id: "org1",
        sid: "s1",
        type: "access",
        iat: 0,
        exp: 0,
      };
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("POST /files/presign-upload returns key, PUT url and publicUrl for a photo", async () => {
    const res = await request(app.getHttpServer())
      .post("/files/presign-upload")
      .send({
        kind: "photo",
        mimeType: "image/jpeg",
        sizeBytes: 1000,
        fileName: "a.jpg",
        listingId: "lst1",
      })
      .expect(200);
    expect(res.body.key).toBe("org1/listings/lst1/photos/uuid.jpg");
    expect(res.body.method).toBe("PUT");
    expect(res.body.publicUrl).toBe("https://cdn/org1/listings/lst1/photos/uuid.jpg");
  });

  it("POST /files/presign-upload rejects an unsupported MIME (400 VALIDATION_ERROR)", async () => {
    const res = await request(app.getHttpServer())
      .post("/files/presign-upload")
      .send({
        kind: "photo",
        mimeType: "image/gif",
        sizeBytes: 1000,
        fileName: "a.gif",
        listingId: "lst1",
      })
      .expect(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "mimeType" })]),
    );
  });

  it("POST /files/presign-upload rejects an unknown field (forbidNonWhitelisted)", async () => {
    await request(app.getHttpServer())
      .post("/files/presign-upload")
      .send({
        kind: "photo",
        mimeType: "image/jpeg",
        sizeBytes: 1000,
        fileName: "a.jpg",
        listingId: "lst1",
        hacker: true,
      })
      .expect(400);
  });

  it("POST /files/presign-download refuses a non-document key (400)", async () => {
    await request(app.getHttpServer())
      .post("/files/presign-download")
      .send({ key: "org1/branding/logo.png" })
      .expect(400);
  });

  it("POST /files/presign-download refuses a cross-org document key (403)", async () => {
    await request(app.getHttpServer())
      .post("/files/presign-download")
      .send({ key: "org2/listings/l/documents/contract/x.pdf" })
      .expect(403);
  });

  it("POST /files/commit writes a listing photo and returns { key, url } (201)", async () => {
    const res = await request(app.getHttpServer())
      .post("/files/commit")
      .send({
        key: "org1/listings/lst1/photos/uuid.jpg",
        entity: "listing-photo",
        entityId: "lst1",
        meta: { position: 1 },
      })
      .expect(201);
    expect(res.body).toEqual({
      key: "org1/listings/lst1/photos/uuid.jpg",
      url: "https://cdn/org1/listings/lst1/photos/uuid.jpg",
    });
    expect(repoMock.createListingPhoto).toHaveBeenCalled();
  });

  it("answers 503 STORAGE_NOT_CONFIGURED on every files route when storage is off", async () => {
    // The real guard of an unconfigured StorageService (empty config, no network).
    const unconfigured = new StorageService({ get: () => undefined } as unknown as ConfigService);
    storageMock.assertConfigured.mockImplementation(() => unconfigured.assertConfigured());
    try {
      const calls = [
        {
          path: "/files/presign-upload",
          body: {
            kind: "photo",
            mimeType: "image/jpeg",
            sizeBytes: 1000,
            fileName: "a.jpg",
            listingId: "lst1",
          },
        },
        {
          path: "/files/presign-download",
          body: { key: "org1/listings/l/documents/contract/x.pdf" },
        },
        {
          path: "/files/commit",
          body: {
            key: "org1/listings/lst1/photos/uuid.jpg",
            entity: "listing-photo",
            entityId: "lst1",
          },
        },
      ];
      for (const { path, body } of calls) {
        const res = await request(app.getHttpServer()).post(path).send(body).expect(503);
        expect(res.body).toEqual({
          statusCode: 503,
          code: "STORAGE_NOT_CONFIGURED",
          message: "File storage is not configured on this server.",
        });
      }
    } finally {
      storageMock.assertConfigured.mockReset();
    }
  });
});

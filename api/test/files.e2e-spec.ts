import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import {
  ObjectHead,
  PresignDownloadResult,
  PresignUploadInput,
  PresignUploadResult,
  StorageService,
} from "../src/common/services/storage.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { waitUntil } from "./realtime-helpers";

const PASSWORD = "Password123!";
const SUFFIX = "e2e-files";
const CDN = "https://fake-cdn";
const MB = 1024 * 1024;

/**
 * In-memory object storage: the real key building / public URLs, but presigning returns
 * `https://fake-storage/<key>` and `put()` stands in for the browser upload. `configured` can be
 * flipped to exercise the 503 path.
 */
class FakeStorage extends StorageService {
  readonly objects = new Map<string, ObjectHead>();
  enabled = true;

  constructor() {
    const env: Record<string, string> = {
      R2_ENDPOINT: "http://fake-storage",
      R2_ACCESS_KEY_ID: "fake",
      R2_SECRET_ACCESS_KEY: "fake",
      R2_BUCKET_NAME: "fake",
      R2_PUBLIC_URL: CDN,
    };
    super({ get: (name: string) => env[name] } as unknown as ConfigService);
  }

  put(key: string, contentType: string, contentLength = 1000): void {
    this.objects.set(key, { contentType, contentLength });
  }

  override isConfigured(): boolean {
    return this.enabled;
  }

  override presignUpload(input: PresignUploadInput): Promise<PresignUploadResult> {
    this.assertConfigured();
    return Promise.resolve({
      url: `https://fake-storage/${input.key}`,
      method: "PUT",
      headers: { "Content-Type": input.mimeType },
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
  }

  override presignDownload(key: string): Promise<PresignDownloadResult> {
    this.assertConfigured();
    return Promise.resolve({
      url: `https://fake-storage/${key}?signed`,
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
  }

  override headObject(key: string): Promise<ObjectHead | null> {
    this.assertConfigured();
    return Promise.resolve(this.objects.get(key) ?? null);
  }

  override deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
    return Promise.resolve();
  }
}

interface Actor {
  id: string;
  token: string;
}

// Eight logins (bcrypt) plus two orgs in beforeAll.
jest.setTimeout(30_000);

describe("Files (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let crypto: CryptoService;
  const storage = new FakeStorage();

  let orgId = "";
  let otherOrgId = "";
  let listingId = "";
  let lockedListingId = "";
  let lockedPhotoId = "";
  const userIds: string[] = [];
  let passwordHash = "";

  let admin: Actor;
  let manager: Actor;
  let agent: Actor;
  let agent2: Actor;
  let owner: Actor;
  let owner2: Actor;
  let sysadmin: Actor;
  let otherAdmin: Actor;

  const server = () => app.getHttpServer() as Parameters<typeof request>[0];
  const auth = (a: Actor) => ({ Authorization: `Bearer ${a.token}` });

  async function createOrg(name: string): Promise<string> {
    const stamp = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    const org = await prisma.organization.create({
      data: {
        name,
        cui: `${name}-${stamp}`,
        legalForm: "SRL",
        registrationNumber: "J1",
        address: "a",
        city: "Cluj",
        county: "Cluj",
        contactEmail: `${name}@e2e.ro`,
        contactPhone: "1",
        website: "https://e2e",
        subdomain: `${name}-${stamp}`,
        billingEmail: `${name}@e2e.ro`,
        renewalDate: new Date(),
        status: "ACTIVE",
      },
    });
    return org.id;
  }

  async function seedUser(label: string, role: string, organizationId: string | null) {
    const email = `${label}@${SUFFIX}.ro`;
    passwordHash ||= await crypto.hashPassword(PASSWORD);
    const data = {
      passwordHash,
      status: "ACTIVE" as const,
      role: role as never,
      organization_id: organizationId,
      avatarUrl: null,
    };
    const user = await prisma.user.upsert({
      where: { email },
      update: data,
      create: { ...data, email, firstName: "E2E", lastName: label, avatarInitials: "EF" },
    });
    userIds.push(user.id);
    await prisma.userSession.deleteMany({ where: { user_id: user.id } });
    const res = await request(server()).post("/api/auth/login").send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return { id: user.id, token: res.body.token as string };
  }

  /** presign → fake PUT → commit; returns the commit response. */
  async function upload(
    actor: Actor,
    presign: Record<string, unknown>,
    commit: (key: string) => Record<string, unknown>,
    put: { contentType?: string; size?: number } = {},
    query = "",
  ) {
    const pre = await request(server())
      .post(`/api/files/presign-upload${query}`)
      .set(auth(actor))
      .send({ fileName: "f", sizeBytes: 1000, ...presign });
    expect(pre.status).toBe(200);
    const key = pre.body.key as string;
    expect(pre.body.url).toBe(`https://fake-storage/${key}`);
    storage.put(key, put.contentType ?? (presign.mimeType as string), put.size ?? 1000);
    return request(server()).post(`/api/files/commit${query}`).set(auth(actor)).send(commit(key));
  }

  const uploadPhoto = (actor: Actor, listing = listingId) =>
    upload(actor, { kind: "photo", mimeType: "image/jpeg", listingId: listing }, (key) => ({
      key,
      entity: "listing-photo",
      entityId: listing,
    }));

  const uploadDocument = (actor: Actor, kind = "contract") =>
    upload(
      actor,
      { kind: "document", mimeType: "application/pdf", listingId, documentKind: kind },
      (key) => ({
        key,
        entity: "listing-document",
        entityId: listingId,
        meta: { kind, fileName: `${kind}.pdf` },
      }),
    );

  /** The audit write is fire-and-forget after the response — wait for it. */
  async function findAudit(action: string, actorId: string) {
    const where = { action, actor_id: actorId };
    await waitUntil(async () => (await prisma.auditLog.count({ where })) > 0, 2000);
    return prisma.auditLog.findFirst({ where });
  }

  const getListing = (actor: Actor) =>
    request(server()).get(`/api/listings/${listingId}`).set(auth(actor));

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StorageService)
      .useValue(storage)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    crypto = app.get(CryptoService);

    orgId = await createOrg(SUFFIX);
    otherOrgId = await createOrg(`${SUFFIX}-other`);
    await prisma.tenantBranding.create({
      data: {
        organization_id: orgId,
        slug: `${SUFFIX}-${orgId}`,
        organizationName: "Files Org",
        logoAltText: "Files",
        loginImageUrl: "https://images.example.com/login.jpg",
        loginImageAlt: "Login",
        tagline: "t",
        primaryColor: "#123456",
      },
    });

    admin = await seedUser("admin", "ORG_ADMIN", orgId);
    manager = await seedUser("manager", "PUBLISHING_MANAGER", orgId);
    agent = await seedUser("agent", "AGENT", orgId);
    agent2 = await seedUser("agent2", "AGENT", orgId);
    owner = await seedUser("owner", "OWNER", orgId);
    owner2 = await seedUser("owner2", "OWNER", orgId);
    sysadmin = await seedUser("sysadmin", "SYSTEM_ADMINISTRATOR", null);
    otherAdmin = await seedUser("other-admin", "ORG_ADMIN", otherOrgId);

    const property = await prisma.property.create({
      data: {
        organization_id: orgId,
        owner_id: owner.id,
        name: "Files property",
        address: "a",
        city: "Cluj",
        county: "Cluj",
        thumbnailUrl: "u",
        propertyType: "Apartament",
      },
    });
    const base = {
      organization_id: orgId,
      property_id: property.id,
      assigned_agent_id: agent.id,
      otaPlatforms: [],
    };
    listingId = (
      await prisma.listing.create({ data: { ...base, title: "Files", status: "IN_PROGRESS" } })
    ).id;
    const locked = await prisma.listing.create({
      data: { ...base, title: "Locked", status: "APPROVED" },
    });
    lockedListingId = locked.id;
    lockedPhotoId = (
      await prisma.listingPhoto.create({
        data: { organization_id: orgId, listing_id: locked.id, r2Key: "x", url: "u", position: 0 },
      })
    ).id;
  });

  afterAll(async () => {
    const orgs = [orgId, otherOrgId];
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actor_id: { in: userIds } }, { organization_id: { in: orgs } }] },
    });
    await prisma.listing.deleteMany({ where: { organization_id: { in: orgs } } });
    await prisma.property.deleteMany({ where: { organization_id: { in: orgs } } });
    await prisma.tenantBranding.deleteMany({ where: { organization_id: { in: orgs } } });
    await prisma.userSession.deleteMany({ where: { user_id: { in: userIds } } });
    await prisma.refreshToken.deleteMany({ where: { user_id: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgs } } });
    await app.close();
  });

  describe("listing photos", () => {
    it("assigned agent: presign → put → commit appends a photo; a repeat commit is idempotent", async () => {
      const pre = await request(server()).post("/api/files/presign-upload").set(auth(agent)).send({
        kind: "photo",
        mimeType: "image/png",
        sizeBytes: 500,
        fileName: "a.png",
        listingId,
      });
      expect(pre.status).toBe(200);
      expect(pre.body.key).toMatch(new RegExp(`^${orgId}/listings/${listingId}/photos/.+\\.png$`));
      expect(pre.body.publicUrl).toBe(`${CDN}/${pre.body.key}`);
      storage.put(pre.body.key, "image/png", 500);

      const body = { key: pre.body.key, entity: "listing-photo", entityId: listingId };
      const commit = await request(server()).post("/api/files/commit").set(auth(agent)).send(body);
      expect(commit.status).toBe(201);
      expect(commit.body).toEqual({ key: pre.body.key, url: `${CDN}/${pre.body.key}` });

      const again = await request(server()).post("/api/files/commit").set(auth(agent)).send(body);
      expect(again.status).toBe(201);

      const detail = await getListing(agent);
      expect(detail.body.photos).toEqual([
        expect.objectContaining({ url: `${CDN}/${pre.body.key}`, position: 0 }),
      ]);
    });

    it("positions are server-assigned and the checklist marks photos done at 10", async () => {
      for (let i = 0; i < 9; i++) {
        expect((await uploadPhoto(agent)).status).toBe(201);
      }
      const detail = await getListing(agent);
      expect(detail.body.photos.map((p: { position: number }) => p.position)).toEqual([
        0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
      ]);
      const checklist = await request(server())
        .get(`/api/listings/${listingId}/checklist`)
        .set(auth(agent));
      expect(checklist.body.find((i: { id: string }) => i.id === "photos").done).toBe(true);
    });

    it.each([
      ["an unassigned agent", () => agent2],
      ["an OWNER", () => owner],
      ["a PUBLISHING_MANAGER", () => manager],
    ])("presign is 403 for %s", async (_label, actor) => {
      const res = await request(server())
        .post("/api/files/presign-upload")
        .set(auth(actor()))
        .send({ kind: "photo", mimeType: "image/jpeg", sizeBytes: 1, fileName: "a", listingId });
      expect(res.status).toBe(403);
    });

    it("presign is 404 for another org's admin and 400 for a listingId with odd characters", async () => {
      const send = (actor: Actor, id: string) =>
        request(server()).post("/api/files/presign-upload").set(auth(actor)).send({
          kind: "photo",
          mimeType: "image/jpeg",
          sizeBytes: 1,
          fileName: "a",
          listingId: id,
        });
      expect((await send(otherAdmin, listingId)).status).toBe(404);
      const bad = await send(agent, "../x");
      expect(bad.status).toBe(400);
      expect(bad.body.code).toBe("VALIDATION_ERROR");
    });

    it("commit rejects another org's key (400 key) and a key never uploaded (FILE_NOT_UPLOADED)", async () => {
      const foreign = `${otherOrgId}/listings/${listingId}/photos/0b3c1f9e-8d2a-4c47-9f3e-1a2b3c4d5e6f.jpg`;
      storage.put(foreign, "image/jpeg");
      const res = await request(server())
        .post("/api/files/commit")
        .set(auth(agent))
        .send({ key: foreign, entity: "listing-photo", entityId: listingId });
      expect(res.status).toBe(400);
      expect(res.body.errors).toEqual([expect.objectContaining({ field: "key" })]);

      const pre = await request(server())
        .post("/api/files/presign-upload")
        .set(auth(agent))
        .send({ kind: "photo", mimeType: "image/jpeg", sizeBytes: 1, fileName: "a", listingId });
      const missing = await request(server())
        .post("/api/files/commit")
        .set(auth(agent))
        .send({ key: pre.body.key, entity: "listing-photo", entityId: listingId });
      expect(missing.status).toBe(400);
      expect(missing.body.code).toBe("FILE_NOT_UPLOADED");
    });

    it("an oversize object is rejected and removed from storage", async () => {
      const res = await upload(
        agent,
        { kind: "photo", mimeType: "image/jpeg", listingId },
        (key) => ({ key, entity: "listing-photo", entityId: listingId }),
        { size: 11 * MB },
      );
      expect(res.status).toBe(400);
      expect(res.body.errors).toEqual([expect.objectContaining({ field: "sizeBytes" })]);
      const leftovers = [...storage.objects.entries()].filter(
        ([, h]) => h.contentLength === 11 * MB,
      );
      expect(leftovers).toEqual([]);
    });

    it("DELETE /listings/:id/photos/:photoId → 204, object gone, then 404", async () => {
      const detail = await getListing(agent);
      const photo = detail.body.photos[0] as { id: string; url: string };
      const key = photo.url.slice(CDN.length + 1);
      expect(storage.objects.has(key)).toBe(true);

      const del = await request(server())
        .delete(`/api/listings/${listingId}/photos/${photo.id}`)
        .set(auth(agent));
      expect(del.status).toBe(204);
      expect(storage.objects.has(key)).toBe(false);

      const audit = await findAudit("listing.photo_delete", agent.id);
      expect(audit?.entityId).toBe(photo.id);

      const again = await request(server())
        .delete(`/api/listings/${listingId}/photos/${photo.id}`)
        .set(auth(agent));
      expect(again.status).toBe(404);
    });

    it("DELETE on a locked listing is 403 for the agent", async () => {
      const res = await request(server())
        .delete(`/api/listings/${lockedListingId}/photos/${lockedPhotoId}`)
        .set(auth(agent));
      expect(res.status).toBe(403);
    });
  });

  describe("listing documents", () => {
    let docKey = "";
    let docId = "";

    it("commit stores the document; the listing detail exposes key and uploadedAt", async () => {
      const res = await uploadDocument(agent);
      expect(res.status).toBe(201);
      expect(res.body.url).toContain("?signed");
      docKey = res.body.key as string;

      const detail = await getListing(agent);
      const doc = detail.body.documents.find((d: { kind: string }) => d.kind === "contract");
      expect(doc).toMatchObject({
        key: docKey,
        fileName: "contract.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1000,
      });
      expect(typeof doc.uploadedAt).toBe("string");
      docId = doc.id as string;

      const audit = await findAudit("file.commit", agent.id);
      expect(audit).not.toBeNull();
    });

    it.each([
      ["ORG_ADMIN", () => admin],
      ["the assigned agent", () => agent],
      ["the owning OWNER", () => owner],
    ])("presign-download is 200 for %s", async (_label, actor) => {
      const res = await request(server())
        .post("/api/files/presign-download")
        .set(auth(actor()))
        .send({ key: docKey });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        url: `https://fake-storage/${docKey}?signed`,
        expiresAt: expect.any(String),
      });
    });

    it("writes a file.download audit row for the document", async () => {
      const audit = await findAudit("file.download", admin.id);
      expect(audit).toMatchObject({ entity: "ListingDocument", entityId: docId });
    });

    it("presign-download is 404 for another OWNER and for another org", async () => {
      for (const actor of [owner2, otherAdmin]) {
        const res = await request(server())
          .post("/api/files/presign-download")
          .set(auth(actor))
          .send({ key: docKey });
        expect(res.status).toBe(404);
      }
    });

    it("a document row without an object answers 404 FILE_NOT_FOUND", async () => {
      const key = `${orgId}/listings/${listingId}/documents/iban/seed.pdf`;
      await prisma.listingDocument.create({
        data: {
          organization_id: orgId,
          listing_id: listingId,
          kind: "iban",
          r2Key: key,
          fileName: "iban.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1,
        },
      });
      const res = await request(server())
        .post("/api/files/presign-download")
        .set(auth(admin))
        .send({ key });
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("FILE_NOT_FOUND");
    });

    it("replacing the document deletes the previous object", async () => {
      expect(storage.objects.has(docKey)).toBe(true);
      const res = await uploadDocument(agent);
      expect(res.status).toBe(201);
      expect(storage.objects.has(docKey)).toBe(false);
      const detail = await getListing(agent);
      const docs = detail.body.documents.filter((d: { kind: string }) => d.kind === "contract");
      expect(docs).toEqual([expect.objectContaining({ id: docId, key: res.body.key })]);
    });
  });

  describe("branding images", () => {
    it("ORG_ADMIN commits a logo; a second logo replaces and deletes the first object", async () => {
      const logo = () =>
        upload(admin, { kind: "logo", mimeType: "image/png" }, (key) => ({
          key,
          entity: "branding-logo",
          entityId: orgId,
        }));
      const first = await logo();
      expect(first.status).toBe(201);
      const branding = await prisma.tenantBranding.findUnique({
        where: { organization_id: orgId },
      });
      expect(branding?.logoUrl).toBe(first.body.url);

      const second = await logo();
      expect(second.status).toBe(201);
      expect(storage.objects.has(first.body.key as string)).toBe(false);
    });

    it("an AGENT cannot presign a logo (403)", async () => {
      const res = await request(server())
        .post("/api/files/presign-upload")
        .set(auth(agent))
        .send({ kind: "logo", mimeType: "image/png", sizeBytes: 1, fileName: "l.png" });
      expect(res.status).toBe(403);
    });

    it("ORG_ADMIN commits a login image (external previous URL kept)", async () => {
      const res = await upload(admin, { kind: "login-image", mimeType: "image/jpeg" }, (key) => ({
        key,
        entity: "branding-login-image",
        entityId: orgId,
      }));
      expect(res.status).toBe(201);
      const branding = await prisma.tenantBranding.findUnique({
        where: { organization_id: orgId },
      });
      expect(branding?.loginImageUrl).toBe(res.body.url);
    });

    it("a sysadmin uploads the org logo with ?organizationId=", async () => {
      const res = await upload(
        sysadmin,
        { kind: "logo", mimeType: "image/webp" },
        (key) => ({ key, entity: "branding-logo", entityId: orgId }),
        {},
        `?organizationId=${orgId}`,
      );
      expect(res.status).toBe(201);
      expect(res.body.key).toMatch(new RegExp(`^${orgId}/branding/logo-`));
    });
  });

  describe("avatars", () => {
    it("a sysadmin without an organization uploads their own avatar under _user/", async () => {
      const res = await upload(sysadmin, { kind: "avatar", mimeType: "image/jpeg" }, (key) => ({
        key,
        entity: "avatar",
        entityId: sysadmin.id,
      }));
      expect(res.status).toBe(201);
      expect(res.body.key).toMatch(new RegExp(`^_user/avatars/${sysadmin.id}-`));
      const user = await prisma.user.findUnique({ where: { id: sysadmin.id } });
      expect(user?.avatarUrl).toBe(res.body.url);
    });

    it("an OWNER sets their own avatar; another user's is 403", async () => {
      const own = await upload(owner, { kind: "avatar", mimeType: "image/png" }, (key) => ({
        key,
        entity: "avatar",
        entityId: owner.id,
      }));
      expect(own.status).toBe(201);
      const other = await request(server())
        .post("/api/files/presign-upload")
        .set(auth(owner))
        .send({
          kind: "avatar",
          mimeType: "image/png",
          sizeBytes: 1,
          fileName: "a",
          entityId: agent.id,
        });
      expect(other.status).toBe(403);
    });
  });

  it("answers 503 STORAGE_NOT_CONFIGURED when storage is off", async () => {
    storage.enabled = false;
    try {
      const res = await request(server())
        .post("/api/files/presign-upload")
        .set(auth(agent))
        .send({ kind: "photo", mimeType: "image/jpeg", sizeBytes: 1, fileName: "a", listingId });
      expect(res.status).toBe(503);
      expect(res.body.code).toBe("STORAGE_NOT_CONFIGURED");
    } finally {
      storage.enabled = true;
    }
  });
});

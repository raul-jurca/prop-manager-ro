import { getQueueToken, getSharedConfigToken } from "@nestjs/bullmq";
import { ConfigService } from "@nestjs/config";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { OtaSync } from "@prisma/client";
import { Job, Queue } from "bullmq";
import { AppModule } from "../src/app.module";
import { OTA_ADAPTERS } from "../src/modules/ota/adapters/ota-adapter.registry";
import { buildOtaAdapters } from "../src/modules/ota/adapters/ota-adapters.provider";
import { OTA_SYNC_QUEUE } from "../src/modules/ota/ota.constants";
import { bullRootOptions } from "../src/modules/ota/ota.module";
import { OtaSyncJobData } from "../src/modules/ota/ota.types";
import { waitUntil } from "./realtime-helpers";
import { PrismaService } from "../src/prisma/prisma.service";
import { CryptoService } from "../src/common/services/crypto.service";

const PASSWORD = "Password123!";
const MANAGER_EMAIL = "e2e-ota-mgr@a.ro";
const AGENT_EMAIL = "e2e-ota-agent@a.ro";

// Needs Postgres AND Redis (`npm run db:up`): the publish goes through the real state machine,
// OTA_PUBLISH_QUEUE (BullMQ) and the in-process OtaSyncProcessor worker, which pushes through the
// sandbox adapters. They are overridden here as if OTA_SANDBOX_FAIL_PLATFORMS=VRBO.
// The queues get their own BullMQ prefix, so no other worker on the same Redis (another spec's app,
// a running dev API / container) can take these jobs and push them with the default sandbox.
describe("OTA publish (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let crypto: CryptoService;

  let orgId = "";
  let approvedListingId = "";
  let pendingListingId = "";
  let failingListingId = "";
  let propertyId = "";
  let managerToken = "";
  let agentToken = "";

  async function seedUser(
    email: string,
    role: string,
    firstName: string,
    lastName: string,
  ): Promise<string> {
    const passwordHash = await crypto.hashPassword(PASSWORD);
    const data = {
      passwordHash,
      firstName,
      lastName,
      status: "ACTIVE" as const,
      role: role as never,
      organization_id: orgId,
    };
    const user = await prisma.user.upsert({
      where: { email },
      update: data,
      create: { ...data, email, avatarInitials: `${firstName[0]}${lastName[0]}` },
    });
    return user.id;
  }

  async function login(email: string): Promise<string> {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) await prisma.userSession.deleteMany({ where: { user_id: user.id } });
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  const channelsOf = (listingId: string) =>
    prisma.otaSync.findMany({ where: { listing_id: listingId }, orderBy: { platform: "asc" } });

  const photos = () => ({
    create: [0, 1].map((position) => ({
      organization_id: orgId,
      r2Key: `${orgId}/listings/e2e/photos/seed-${position}.jpg`,
      url: `https://cdn.example/ota-${position}.jpg`,
      position,
    })),
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // The real factory, as if OTA_SANDBOX_FAIL_PLATFORMS=VRBO and no webhook secret.
      .overrideProvider(OTA_ADAPTERS)
      .useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService) =>
          buildOtaAdapters({
            get: (key: string): unknown =>
              ({ OTA_SANDBOX_FAIL_PLATFORMS: "VRBO", OTA_SANDBOX_WEBHOOK_SECRET: "" })[key] ??
              config.get(key),
          } as ConfigService),
      })
      .overrideProvider(getSharedConfigToken())
      .useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService) => ({
          ...bullRootOptions(config),
          prefix: `e2e-ota-${process.pid}`,
        }),
      })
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

    const stamp = Date.now();
    const org = await prisma.organization.create({
      data: {
        name: "E2E OTA Org",
        cui: `E2E-OTA-${stamp}`,
        legalForm: "SRL",
        registrationNumber: "J1",
        address: "a",
        city: "Cluj",
        county: "Cluj",
        contactEmail: "ota@e2e.ro",
        contactPhone: "1",
        website: "https://ota",
        subdomain: `e2e-ota-${stamp}`,
        billingEmail: "ota@e2e.ro",
        renewalDate: new Date(),
      },
    });
    orgId = org.id;

    await seedUser(MANAGER_EMAIL, "PUBLISHING_MANAGER", "Pub", "Manager");
    const agentId = await seedUser(AGENT_EMAIL, "AGENT", "Aria", "Agent");

    const property = await prisma.property.create({
      data: {
        organization_id: orgId,
        owner_id: agentId,
        name: "OTA Test Apartment",
        address: "addr",
        city: "Cluj",
        county: "Cluj",
        thumbnailUrl: "https://cdn.example/ota-thumb.jpg",
        propertyType: "Apartament",
      },
    });
    propertyId = property.id;

    const approved = await prisma.listing.create({
      data: {
        organization_id: orgId,
        property_id: propertyId,
        assigned_agent_id: agentId,
        title: "OTA approved listing",
        status: "APPROVED",
        otaPlatforms: ["Booking", "Airbnb"],
        photos: photos(),
      },
    });
    approvedListingId = approved.id;

    const pending = await prisma.listing.create({
      data: {
        organization_id: orgId,
        property_id: propertyId,
        assigned_agent_id: agentId,
        title: "OTA pending listing",
        status: "PENDING_APPROVAL",
        otaPlatforms: ["VRBO"],
      },
    });
    pendingListingId = pending.id;

    const failing = await prisma.listing.create({
      data: {
        organization_id: orgId,
        property_id: propertyId,
        assigned_agent_id: agentId,
        title: "OTA failing listing",
        status: "APPROVED",
        otaPlatforms: ["Booking", "VRBO"],
        photos: photos(),
      },
    });
    failingListingId = failing.id;

    managerToken = await login(MANAGER_EMAIL);
    agentToken = await login(AGENT_EMAIL);
  });

  afterAll(async () => {
    await prisma.listing.deleteMany({ where: { organization_id: orgId } });
    await prisma.property.deleteMany({ where: { organization_id: orgId } });
    await prisma.notification.deleteMany({ where: { organization_id: orgId } });
    await prisma.auditLog.deleteMany({ where: { organization_id: orgId } });
    await prisma.userSession.deleteMany({ where: { user: { organization_id: orgId } } });
    await prisma.user.deleteMany({ where: { organization_id: orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    // Drop this run's prefixed queue keys (the failed VRBO job is kept by removeOnFail).
    await app.get<Queue>(getQueueToken(OTA_SYNC_QUEUE)).obliterate({ force: true });
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${managerToken}` });

  it("GET /api/approvals/queue returns the snake_case listing shape with agent_name + property", async () => {
    const res = await request(app.getHttpServer()).get("/api/approvals/queue").set(auth());
    expect(res.status).toBe(200);
    const item = (res.body as Array<Record<string, unknown>>).find(
      (i) => i.id === pendingListingId,
    );
    expect(item).toEqual({
      id: pendingListingId,
      property_id: propertyId,
      title: "OTA pending listing",
      status: "PENDING_APPROVAL",
      assigned_agent_id: expect.any(String),
      updated_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      ota_platforms: ["VRBO"],
      agent_name: "Aria Agent",
      property: {
        id: propertyId,
        name: "OTA Test Apartment",
        city: "Cluj",
        thumbnail_url: "https://cdn.example/ota-thumb.jpg",
      },
    });
    expect((res.body as Array<{ id: string }>).some((i) => i.id === approvedListingId)).toBe(false);
  });

  it("POST /api/approvals/:id/publish goes LIVE and the OTA channels reach SYNCED", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/approvals/${approvedListingId}/publish`)
      .set(auth())
      .send({});
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("LIVE");

    let rows: OtaSync[] = [];
    await waitUntil(async () => {
      rows = await channelsOf(approvedListingId);
      return rows.length > 0 && rows.every((row) => row.state === "SYNCED");
    }, 10_000);
    expect(rows.map((r) => [r.platform, r.state])).toEqual([
      ["Booking", "SYNCED"],
      ["Airbnb", "SYNCED"],
    ]);
    expect(rows.every((r) => r.organization_id === orgId)).toBe(true);
    expect(rows.every((r) => r.lastError === null && r.lastSyncAt !== null)).toBe(true);
    // The sandbox adapter's stable channel id.
    expect(rows.map((r) => r.externalId)).toEqual([
      `sbx-booking-${approvedListingId}`,
      `sbx-airbnb-${approvedListingId}`,
    ]);
  }, 20_000);

  it("a platform the sandbox rejects ends FAILED after the retries, the others SYNCED", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/approvals/${failingListingId}/publish`)
      .set(auth())
      .send({});
    expect(res.status).toBe(200);

    const queue = app.get<Queue<OtaSyncJobData>>(getQueueToken(OTA_SYNC_QUEUE));
    // Rows are written before the publish answers.
    const vrbo = await prisma.otaSync.findFirstOrThrow({
      where: { listing_id: failingListingId, platform: "VRBO" },
    });
    // BullMQ retries 3 times (2 s, then 4 s back-off) before the job lands in "failed".
    let failedJob: Job<OtaSyncJobData> | undefined;
    await waitUntil(async () => {
      failedJob = (await queue.getFailed()).find((j) => j.data.otaSyncId === vrbo.id);
      return failedJob !== undefined;
    }, 20_000);
    expect(failedJob?.attemptsMade).toBe(3);

    const rows = await channelsOf(failingListingId);
    expect(rows.map((r) => [r.platform, r.state])).toEqual([
      ["Booking", "SYNCED"],
      ["VRBO", "FAILED"],
    ]);
    expect(rows[1].lastError).toBe("Sandbox: VRBO rejected the listing");
    expect(rows[1].externalId).toBeNull();
  }, 30_000);

  it("GET /api/ota/adapter reports the sandbox to the PM and is 403 for an agent", async () => {
    const res = await request(app.getHttpServer()).get("/api/ota/adapter").set(auth());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: {
        mode: "sandbox",
        webhooksEnabled: false,
        platforms: ["Booking", "Airbnb", "VRBO", "Expedia"],
      },
    });

    const agent = await request(app.getHttpServer())
      .get("/api/ota/adapter")
      .set({ Authorization: `Bearer ${agentToken}` });
    expect(agent.status).toBe(403);
  });

  it("GET /api/ota/channels lists the published listing with both platforms", async () => {
    const res = await request(app.getHttpServer()).get("/api/ota/channels").set(auth());
    expect(res.status).toBe(200);
    const group = (
      res.body.data as Array<{ listingId: string; title: string; channels: OtaSync[] }>
    ).find((g) => g.listingId === approvedListingId);
    expect(group?.title).toBe("OTA approved listing");
    expect(group?.channels.map((c) => c.platform).sort()).toEqual(["Airbnb", "Booking"]);
  });

  it("GET /api/listings/:id exposes assigned_agent_name", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/listings/${approvedListingId}`)
      .set(auth());
    expect(res.status).toBe(200);
    expect(res.body.assigned_agent_name).toBe("Aria Agent");
  });

  it("DELETE /api/ota/listings/:id/:platform unpublishes and removes the channel (204)", async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/ota/listings/${approvedListingId}/Airbnb`)
      .set(auth());
    expect(res.status).toBe(204);
    expect((await channelsOf(approvedListingId)).map((r) => r.platform)).toEqual(["Booking"]);

    const again = await request(app.getHttpServer())
      .delete(`/api/ota/listings/${approvedListingId}/Airbnb`)
      .set(auth());
    expect(again.status).toBe(404);
  });
});

import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { OtaSync } from "@prisma/client";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { CryptoService } from "../src/common/services/crypto.service";

const PASSWORD = "Password123!";
const MANAGER_EMAIL = "e2e-ota-mgr@a.ro";
const AGENT_EMAIL = "e2e-ota-agent@a.ro";

// Needs Postgres AND Redis (`npm run db:up`): the publish goes through the real state machine,
// OTA_PUBLISH_QUEUE (BullMQ) and the in-process OtaSyncProcessor worker.
describe("OTA publish (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let crypto: CryptoService;

  let orgId = "";
  let approvedListingId = "";
  let pendingListingId = "";
  let propertyId = "";
  let managerToken = "";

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

  async function waitForSynced(listingId: string, timeoutMs: number): Promise<OtaSync[]> {
    const deadline = Date.now() + timeoutMs;
    let rows: OtaSync[] = [];
    while (Date.now() < deadline) {
      rows = await prisma.otaSync.findMany({ where: { listing_id: listingId } });
      if (rows.length > 0 && rows.every((r) => r.state === "SYNCED")) return rows;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return rows;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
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

    managerToken = await login(MANAGER_EMAIL);
  });

  afterAll(async () => {
    await prisma.listing.deleteMany({ where: { organization_id: orgId } });
    await prisma.property.deleteMany({ where: { organization_id: orgId } });
    await prisma.notification.deleteMany({ where: { organization_id: orgId } });
    await prisma.auditLog.deleteMany({ where: { organization_id: orgId } });
    await prisma.userSession.deleteMany({ where: { user: { organization_id: orgId } } });
    await prisma.user.deleteMany({ where: { organization_id: orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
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

    const rows = await waitForSynced(approvedListingId, 10_000);
    expect(rows.map((r) => r.platform).sort()).toEqual(["Airbnb", "Booking"]);
    expect(rows.every((r) => r.state === "SYNCED")).toBe(true);
    expect(rows.every((r) => r.organization_id === orgId)).toBe(true);
  }, 20_000);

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
});

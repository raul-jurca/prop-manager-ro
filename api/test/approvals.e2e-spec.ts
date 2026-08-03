import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { ListingStatus } from "@prisma/client";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { CryptoService } from "../src/common/services/crypto.service";
import { ApprovalsService } from "../src/modules/approvals/approvals.service";

const PASSWORD = "Password123!";

// The real ApprovalsService delegates to the listing state machine (covered by plan 04's own
// tests). Here we mock it so the e2e can exercise routing, the global guard pipeline (real
// JwtAccessGuard/RolesGuard/AbilityGuard), and DTO validation without seeding listing state.
const approvalsServiceMock = {
  getQueue: jest
    .fn()
    .mockResolvedValue([{ id: "listing_1", status: ListingStatus.PENDING_APPROVAL }]),
  approve: jest.fn().mockResolvedValue({ id: "listing_1", status: ListingStatus.APPROVED }),
  returnToAgent: jest
    .fn()
    .mockResolvedValue({ id: "listing_1", status: ListingStatus.RETURNED_TO_AGENT }),
  suspend: jest.fn().mockResolvedValue({ id: "listing_1", status: ListingStatus.SUSPENDED }),
  publish: jest.fn().mockResolvedValue({ id: "listing_1", status: ListingStatus.LIVE }),
};

describe("Approvals (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let crypto: CryptoService;

  let orgA = "";
  let managerToken = "";
  let agentToken = "";

  async function seedUser(email: string, role: string, organizationId: string): Promise<string> {
    const passwordHash = await crypto.hashPassword(PASSWORD);
    const initials = email.slice(0, 2).toUpperCase();
    const user = await prisma.user.upsert({
      where: { email },
      update: {
        passwordHash,
        status: "ACTIVE",
        role: role as never,
        organization_id: organizationId,
      },
      create: {
        email,
        passwordHash,
        firstName: "E2E",
        lastName: role,
        avatarInitials: initials,
        role: role as never,
        status: "ACTIVE",
        organization_id: organizationId,
      },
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

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ApprovalsService)
      .useValue(approvalsServiceMock)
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

    const now = new Date();
    const orgAr = await prisma.organization.create({
      data: {
        name: "E2E Approvals Org",
        cui: `E2E-APP-${Date.now()}`,
        legalForm: "SRL",
        registrationNumber: "J1",
        address: "a",
        city: "Cluj",
        county: "Cluj",
        contactEmail: "a@e2e.ro",
        contactPhone: "1",
        website: "https://a",
        subdomain: `e2e-app-${Date.now()}`,
        billingEmail: "a@e2e.ro",
        renewalDate: now,
      },
    });
    orgA = orgAr.id;

    await seedUser("e2e-approvals-mgr@a.ro", "PUBLISHING_MANAGER", orgA);
    await seedUser("e2e-approvals-agent@a.ro", "AGENT", orgA);

    managerToken = await login("e2e-approvals-mgr@a.ro");
    agentToken = await login("e2e-approvals-agent@a.ro");
  });

  afterAll(async () => {
    await prisma.userSession.deleteMany({ where: { user: { organization_id: orgA } } });
    await prisma.user.deleteMany({ where: { organization_id: orgA } });
    await prisma.organization.deleteMany({ where: { id: orgA } });
    await app.close();
  });

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  it("GET /api/approvals/queue returns the bare array for a manager", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/approvals/queue")
      .set(auth(managerToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: "listing_1", status: ListingStatus.PENDING_APPROVAL }]);
  });

  it("GET /api/approvals/queue is forbidden for a non-manager role", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/approvals/queue")
      .set(auth(agentToken));
    expect(res.status).toBe(403);
  });

  it("POST /api/approvals/:id/approve returns the bare updated listing", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/approvals/listing_1/approve")
      .set(auth(managerToken))
      .send({});
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: "listing_1", status: ListingStatus.APPROVED });
  });

  it("POST /api/approvals/:id/return rejects a reason shorter than 20 chars with 400 VALIDATION_ERROR", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/approvals/listing_1/return")
      .set(auth(managerToken))
      .send({ reason: "too short" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("POST /api/approvals/:id/return succeeds with a reason >= 20 chars", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/approvals/listing_1/return")
      .set(auth(managerToken))
      .send({ reason: "Photos are blurry and rules are empty." });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: "listing_1", status: ListingStatus.RETURNED_TO_AGENT });
  });

  it("POST /api/approvals/:id/suspend rejects a reason shorter than 10 chars with 400 VALIDATION_ERROR", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/approvals/listing_1/suspend")
      .set(auth(managerToken))
      .send({ reason: "short" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("POST /api/approvals/:id/suspend succeeds with a reason >= 10 chars", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/approvals/listing_1/suspend")
      .set(auth(managerToken))
      .send({ reason: "Owner request" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: "listing_1", status: ListingStatus.SUSPENDED });
  });

  it("POST /api/approvals/:id/publish returns the bare updated listing", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/approvals/listing_1/publish")
      .set(auth(managerToken))
      .send({});
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: "listing_1", status: ListingStatus.LIVE });
  });
});

import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { CryptoService } from "../src/common/services/crypto.service";

const PASSWORD = "Password123!";

interface Actor {
  id: string;
  email: string;
  token: string;
}

describe("Listings (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let crypto: CryptoService;

  let orgA = "";
  let orgB = "";
  let propertyA = "";
  let listingId = "";
  let agent: Actor;
  let manager: Actor;
  let agentB: Actor;

  async function seedUser(
    email: string,
    role: string,
    organizationId: string | null,
  ): Promise<string> {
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
    // Ensure single-session policy never yields a 409 in the suite.
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) await prisma.userSession.deleteMany({ where: { user_id: user.id } });
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return res.body.token as string;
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

    const now = new Date();
    const orgAr = await prisma.organization.create({
      data: {
        name: "E2E Org A",
        cui: `E2E-A-${Date.now()}`,
        legalForm: "SRL",
        registrationNumber: "J1",
        address: "a",
        city: "Cluj",
        county: "Cluj",
        contactEmail: "a@e2e.ro",
        contactPhone: "1",
        website: "https://a",
        subdomain: `e2e-a-${Date.now()}`,
        billingEmail: "a@e2e.ro",
        renewalDate: now,
      },
    });
    const orgBr = await prisma.organization.create({
      data: {
        name: "E2E Org B",
        cui: `E2E-B-${Date.now()}`,
        legalForm: "SRL",
        registrationNumber: "J2",
        address: "b",
        city: "Iasi",
        county: "Iasi",
        contactEmail: "b@e2e.ro",
        contactPhone: "2",
        website: "https://b",
        subdomain: `e2e-b-${Date.now()}`,
        billingEmail: "b@e2e.ro",
        renewalDate: now,
      },
    });
    orgA = orgAr.id;
    orgB = orgBr.id;

    const agentId = await seedUser("e2e-agent@a.ro", "AGENT", orgA);
    const managerId = await seedUser("e2e-mgr@a.ro", "PUBLISHING_MANAGER", orgA);
    const ownerId = await seedUser("e2e-owner@a.ro", "OWNER", orgA);
    const agentBId = await seedUser("e2e-agent@b.ro", "AGENT", orgB);

    const prop = await prisma.property.create({
      data: {
        organization_id: orgA,
        owner_id: ownerId,
        name: "Prop A",
        address: "addr",
        city: "Cluj",
        county: "Cluj",
        thumbnailUrl: "u",
        propertyType: "Apartament",
      },
    });
    propertyA = prop.id;

    agent = { id: agentId, email: "e2e-agent@a.ro", token: await login("e2e-agent@a.ro") };
    manager = { id: managerId, email: "e2e-mgr@a.ro", token: await login("e2e-mgr@a.ro") };
    agentB = { id: agentBId, email: "e2e-agent@b.ro", token: await login("e2e-agent@b.ro") };
  });

  afterAll(async () => {
    await prisma.listing.deleteMany({ where: { organization_id: { in: [orgA, orgB] } } });
    await prisma.property.deleteMany({ where: { organization_id: { in: [orgA, orgB] } } });
    await prisma.userSession.deleteMany({
      where: { user: { organization_id: { in: [orgA, orgB] } } },
    });
    await prisma.user.deleteMany({ where: { organization_id: { in: [orgA, orgB] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } });
    await app.close();
  });

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  it("creates a listing as DRAFT (agent)", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/listings")
      .set(auth(agent.token))
      .send({
        title: "Old town studio",
        property_id: propertyA,
        assigned_agent_id: agent.id,
        ota_platforms: [],
      });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("DRAFT");
    listingId = res.body.id;
  });

  it("PATCH content derives DRAFT -> IN_PROGRESS", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/listings/${listingId}`)
      .set(auth(agent.token))
      .send({ title: "Old town studio, renovated" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("IN_PROGRESS");
  });

  it("PATCH rejects a status field with 400", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/listings/${listingId}`)
      .set(auth(agent.token))
      .send({ status: "LIVE" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("checklist reports incomplete sections", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/listings/${listingId}/checklist`)
      .set(auth(agent.token));
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(7);
    expect(res.body.find((i: { id: string }) => i.id === "photos").done).toBe(false);
  });

  it("rejects → READY_FOR_APPROVAL with 422 CHECKLIST_INCOMPLETE", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/listings/${listingId}/transition`)
      .set(auth(agent.token))
      .send({ status: "READY_FOR_APPROVAL" });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("CHECKLIST_INCOMPLETE");
    expect(Array.isArray(res.body.items)).toBe(true);
  });

  it("advances to READY_FOR_APPROVAL then PENDING_APPROVAL once complete", async () => {
    // Fill scalar + nested content in one PATCH.
    await request(app.getHttpServer())
      .patch(`/api/listings/${listingId}`)
      .set(auth(agent.token))
      .send({
        description: "x".repeat(210),
        houseRules: "No smoking indoors, quiet hours after 22:00 please.",
        defaultAvailability: "available",
        checkinInfo: "Self check-in with a lockbox next to the main door.",
        checkinDays: ["mon", "tue", "wed", "thu", "fri"],
        amenities: ["WiFi", "AC", "Parking"],
        pricing: { minPrice: 100, defaultPrice: 200, cleaningFee: 80, cityTax: 5 },
      })
      .expect(200);

    // The detail returns the saved content so the editor can load it back.
    const detail = await request(app.getHttpServer())
      .get(`/api/listings/${listingId}`)
      .set(auth(agent.token))
      .expect(200);
    expect(detail.body).toMatchObject({
      description: "x".repeat(210),
      houseRules: "No smoking indoors, quiet hours after 22:00 please.",
      defaultAvailability: "available",
      checkinInfo: "Self check-in with a lockbox next to the main door.",
      checkinDays: ["mon", "tue", "wed", "thu", "fri"],
      amenities: expect.arrayContaining(["WiFi", "AC", "Parking"]),
    });

    // Photos + required documents are written directly (Files module territory).
    await prisma.listingPhoto.createMany({
      data: Array.from({ length: 10 }, (_, i) => ({
        organization_id: orgA,
        listing_id: listingId,
        r2Key: `k${i}`,
        url: `https://cdn/${i}.jpg`,
        position: i,
      })),
    });
    await prisma.listingDocument.createMany({
      data: ["contract", "autorizatie", "energetic", "buletin", "iban"].map((kind) => ({
        organization_id: orgA,
        listing_id: listingId,
        kind: kind as never,
        r2Key: `d-${kind}`,
        fileName: `${kind}.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 100,
      })),
    });

    const ready = await request(app.getHttpServer())
      .post(`/api/listings/${listingId}/transition`)
      .set(auth(agent.token))
      .send({ status: "READY_FOR_APPROVAL" });
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe("READY_FOR_APPROVAL");

    const pending = await request(app.getHttpServer())
      .post(`/api/listings/${listingId}/transition`)
      .set(auth(agent.token))
      .send({ status: "PENDING_APPROVAL" });
    expect(pending.status).toBe(200);
    expect(pending.body.status).toBe("PENDING_APPROVAL");

    // The state machine audits each transition exactly once, in the transition's transaction
    // (incl. the DRAFT → IN_PROGRESS derived from the first PATCH).
    const audits = await prisma.auditLog.findMany({
      where: { entityId: listingId, action: "listing.transition" },
      orderBy: { created_at: "asc" },
    });
    expect(audits.map((a) => a.after)).toEqual([
      { status: "IN_PROGRESS" },
      { status: "READY_FOR_APPROVAL" },
      { status: "PENDING_APPROVAL" },
    ]);
    expect(audits.every((a) => a.actor_id === agent.id)).toBe(true);
  });

  it("rejects an illegal jump with 409 INVALID_TRANSITION", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/listings/${listingId}/transition`)
      .set(auth(manager.token))
      .send({ status: "DRAFT" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("INVALID_TRANSITION");
  });

  it("returns 404 for a cross-tenant GET (org B agent cannot see org A listing)", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/listings/${listingId}`)
      .set(auth(agentB.token));
    expect(res.status).toBe(404);
  });

  it("GET /api/listings items carry the assigned agent and owner names", async () => {
    const res = await request(app.getHttpServer()).get("/api/listings").set(auth(manager.token));
    expect(res.status).toBe(200);
    const item = (res.body as { id: string }[]).find((l) => l.id === listingId);
    expect(item).toMatchObject({
      id: listingId,
      assigned_agent_id: agent.id,
      assigned_agent_name: "E2E AGENT",
      owner_name: "E2E OWNER",
    });
  });
});

import { randomUUID } from "crypto";
import { INestApplication } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { TokenService } from "../src/modules/auth/token.service";
import { PrismaService } from "../src/prisma/prisma.service";

describe("PropertiesController (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokens: TokenService;

  let orgA: { id: string };
  let orgB: { id: string };
  let orgAdmin: { id: string; token: string };
  let agent: { id: string; token: string };
  let owner: { id: string; token: string };
  let otherOwnerOrgB: { id: string; token: string };
  let sysAdmin: { id: string; token: string };
  let propertyId: string;

  async function mintSession(userId: string, organizationId: string | null): Promise<string> {
    const session = await prisma.userSession.create({
      data: {
        user_id: userId,
        organization_id: organizationId,
        deviceType: "desktop",
        browser: "Jest",
        os: "Test",
        ipAddress: "127.0.0.1",
        location: "Test",
      },
    });
    const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const auth = await tokens.signAccess({
      sub: userId,
      email: dbUser.email,
      role: dbUser.role,
      organization_id: organizationId,
      sid: session.id,
    });
    return auth.token;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix("api");
    await app.init();
    prisma = app.get(PrismaService);
    tokens = app.get(TokenService);

    const suffix = randomUUID().slice(0, 8);
    orgA = await prisma.organization.create({
      data: {
        name: "Properties E2E Org A",
        cui: `RO-PROPS-A-${suffix}`,
        legalForm: "SRL",
        registrationNumber: "J1",
        address: "Str. A 1",
        city: "Bucharest",
        county: "Bucharest",
        contactEmail: `a-${suffix}@propsE2E.ro`,
        contactPhone: "+40700000001",
        website: "https://a.propsE2E.ro",
        subdomain: `props-a-${suffix}`,
        billingEmail: `billing-a-${suffix}@propsE2E.ro`,
        renewalDate: new Date("2027-01-01T00:00:00.000Z"),
      },
    });
    orgB = await prisma.organization.create({
      data: {
        name: "Properties E2E Org B",
        cui: `RO-PROPS-B-${suffix}`,
        legalForm: "SRL",
        registrationNumber: "J2",
        address: "Str. B 1",
        city: "Cluj",
        county: "Cluj",
        contactEmail: `b-${suffix}@propsE2E.ro`,
        contactPhone: "+40700000002",
        website: "https://b.propsE2E.ro",
        subdomain: `props-b-${suffix}`,
        billingEmail: `billing-b-${suffix}@propsE2E.ro`,
        renewalDate: new Date("2027-01-01T00:00:00.000Z"),
      },
    });

    const orgAdminUser = await prisma.user.create({
      data: {
        email: `org-admin-${suffix}@propsE2E.ro`,
        passwordHash: "x",
        firstName: "Org",
        lastName: "Admin",
        avatarInitials: "OA",
        role: "ORG_ADMIN",
        status: "ACTIVE",
        organization_id: orgA.id,
      },
    });
    const agentUser = await prisma.user.create({
      data: {
        email: `agent-${suffix}@propsE2E.ro`,
        passwordHash: "x",
        firstName: "Test",
        lastName: "Agent",
        avatarInitials: "TA",
        role: "AGENT",
        status: "ACTIVE",
        organization_id: orgA.id,
      },
    });
    const ownerUser = await prisma.user.create({
      data: {
        email: `owner-${suffix}@propsE2E.ro`,
        passwordHash: "x",
        firstName: "Test",
        lastName: "Owner",
        avatarInitials: "TO",
        role: "OWNER",
        status: "ACTIVE",
        organization_id: orgA.id,
      },
    });
    const ownerBUser = await prisma.user.create({
      data: {
        email: `owner-b-${suffix}@propsE2E.ro`,
        passwordHash: "x",
        firstName: "Other",
        lastName: "Owner",
        avatarInitials: "OO",
        role: "OWNER",
        status: "ACTIVE",
        organization_id: orgB.id,
      },
    });
    const sysAdminUser = await prisma.user.create({
      data: {
        email: `sysadmin-${suffix}@propsE2E.ro`,
        passwordHash: "x",
        firstName: "Sys",
        lastName: "Admin",
        avatarInitials: "SA",
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
        organization_id: null,
      },
    });

    orgAdmin = { id: orgAdminUser.id, token: await mintSession(orgAdminUser.id, orgA.id) };
    agent = { id: agentUser.id, token: await mintSession(agentUser.id, orgA.id) };
    owner = { id: ownerUser.id, token: await mintSession(ownerUser.id, orgA.id) };
    otherOwnerOrgB = { id: ownerBUser.id, token: await mintSession(ownerBUser.id, orgB.id) };
    sysAdmin = { id: sysAdminUser.id, token: await mintSession(sysAdminUser.id, null) };
  });

  afterAll(async () => {
    const userIds = [orgAdmin.id, agent.id, owner.id, otherOwnerOrgB.id, sysAdmin.id];
    await prisma.property.deleteMany({ where: { organization_id: { in: [orgA.id, orgB.id] } } });
    await prisma.userSession.deleteMany({ where: { user_id: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
    await app.close();
  });

  it("POST /api/properties lets an OWNER create their own property, seeded ONBOARDING", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/properties")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        name: "Vila Test",
        address: "Str. Test 1",
        city: "Brasov",
        county: "Brasov",
        owner_id: owner.id,
        organization_id: orgA.id, // must be ignored — tenant always comes from the JWT
        property_type: "Vilă",
        rooms: 3,
        bathrooms: 2,
        max_guests: 6,
        floor_area: 100,
      })
      .expect(201);

    expect(res.body).toMatchObject({
      name: "Vila Test",
      owner_id: owner.id,
      organization_id: orgA.id,
      status: "ONBOARDING",
      property_type: "Vilă",
      thumbnail_url: "",
    });
    propertyId = res.body.id;
  });

  it("POST /api/properties rejects an OWNER assigning a different owner_id (403)", async () => {
    await request(app.getHttpServer())
      .post("/api/properties")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        name: "Not mine",
        address: "Str. Test 2",
        city: "Brasov",
        county: "Brasov",
        owner_id: orgAdmin.id,
        property_type: "Apartament",
      })
      .expect(403);
  });

  it("GET /api/properties scopes OWNER to their own properties only", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/properties")
      .set("Authorization", `Bearer ${owner.token}`)
      .expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].id).toBe(propertyId);
  });

  it("GET /api/properties lets AGENT see every property in the org (no owner filter)", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/properties")
      .set("Authorization", `Bearer ${agent.token}`)
      .expect(200);
    expect(res.body.some((p: { id: string }) => p.id === propertyId)).toBe(true);
  });

  it("GET /api/properties/:id 404s for a user in a different organization", async () => {
    await request(app.getHttpServer())
      .get(`/api/properties/${propertyId}`)
      .set("Authorization", `Bearer ${otherOwnerOrgB.token}`)
      .expect(404);
  });

  it("PATCH /api/properties/:id lets ORG_ADMIN update fields, maps property_type back to diacritics, and ignores organization_id", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/properties/${propertyId}`)
      .set("Authorization", `Bearer ${orgAdmin.token}`)
      .send({ property_type: "Cameră", rooms: 1, organization_id: orgB.id })
      .expect(200);
    expect(res.body.property_type).toBe("Cameră");
    expect(res.body.rooms).toBe(1);
    expect(res.body.organization_id).toBe(orgA.id);
  });

  it("PATCH /api/properties/:id 404s when a different org's OWNER attempts it", async () => {
    await request(app.getHttpServer())
      .patch(`/api/properties/${propertyId}`)
      .set("Authorization", `Bearer ${otherOwnerOrgB.token}`)
      .send({ name: "Hijacked" })
      .expect(404);
  });

  it("GET /api/properties requires ?organizationId= for SYSTEM_ADMINISTRATOR, then scopes to it", async () => {
    await request(app.getHttpServer())
      .get("/api/properties")
      .set("Authorization", `Bearer ${sysAdmin.token}`)
      .expect(400);

    const res = await request(app.getHttpServer())
      .get(`/api/properties?organizationId=${orgA.id}`)
      .set("Authorization", `Bearer ${sysAdmin.token}`)
      .expect(200);
    expect(res.body.some((p: { id: string }) => p.id === propertyId)).toBe(true);
  });
});

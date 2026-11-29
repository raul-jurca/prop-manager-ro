import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { TokenService } from "../src/modules/auth/token.service";
import { PrismaService } from "../src/prisma/prisma.service";

describe("Audit (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokens: TokenService;

  let orgA: { id: string };
  let orgB: { id: string };
  let sysAdminId: string;
  let orgAAdminId: string;
  let orgBAdminId: string;
  let publishingManagerId: string;
  let sysAdminToken: string;
  let orgAAdminToken: string;
  let publishingManagerToken: string;
  let logOrgA: string;
  let logOrgB: string;
  let logSystem: string;

  async function makeSessionToken(input: {
    userId: string;
    email: string;
    role: "SYSTEM_ADMINISTRATOR" | "ORG_ADMIN" | "PUBLISHING_MANAGER";
    organizationId: string | null;
  }): Promise<string> {
    const session = await prisma.userSession.create({
      data: {
        user_id: input.userId,
        organization_id: input.organizationId,
        deviceType: "desktop",
        browser: "Chrome",
        os: "macOS",
        ipAddress: "127.0.0.1",
        location: "Bucharest, Romania",
      },
    });
    const { token } = await tokens.signAccess({
      sub: input.userId,
      email: input.email,
      role: input.role,
      organization_id: input.organizationId,
      sid: session.id,
    });
    return token;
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
    tokens = app.get(TokenService);

    orgA = await prisma.organization.create({
      data: {
        name: "Audit E2E Org A",
        cui: "AUDITE2EA",
        legalForm: "SRL",
        registrationNumber: "J40/1/2026",
        address: "Str. Test 1",
        city: "Bucharest",
        county: "Bucharest",
        contactEmail: "orga@audit-e2e.ro",
        contactPhone: "0700000001",
        website: "https://orga.audit-e2e.ro",
        subdomain: "audit-e2e-a",
        billingEmail: "billing-a@audit-e2e.ro",
        renewalDate: new Date("2027-01-01"),
      },
    });
    orgB = await prisma.organization.create({
      data: {
        name: "Audit E2E Org B",
        cui: "AUDITE2EB",
        legalForm: "SRL",
        registrationNumber: "J40/2/2026",
        address: "Str. Test 2",
        city: "Cluj",
        county: "Cluj",
        contactEmail: "orgb@audit-e2e.ro",
        contactPhone: "0700000002",
        website: "https://orgb.audit-e2e.ro",
        subdomain: "audit-e2e-b",
        billingEmail: "billing-b@audit-e2e.ro",
        renewalDate: new Date("2027-01-01"),
      },
    });

    const sysAdmin = await prisma.user.create({
      data: {
        email: "sysadmin@audit-e2e.ro",
        passwordHash: "unused",
        firstName: "Sys",
        lastName: "Admin",
        avatarInitials: "SA",
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
        organization_id: null,
      },
    });
    sysAdminId = sysAdmin.id;

    const orgAAdmin = await prisma.user.create({
      data: {
        email: "admin-a@audit-e2e.ro",
        passwordHash: "unused",
        firstName: "Admin",
        lastName: "A",
        avatarInitials: "AA",
        role: "ORG_ADMIN",
        status: "ACTIVE",
        organization_id: orgA.id,
      },
    });
    orgAAdminId = orgAAdmin.id;

    const orgBAdmin = await prisma.user.create({
      data: {
        email: "admin-b@audit-e2e.ro",
        passwordHash: "unused",
        firstName: "Admin",
        lastName: "B",
        avatarInitials: "AB",
        role: "ORG_ADMIN",
        status: "ACTIVE",
        organization_id: orgB.id,
      },
    });
    orgBAdminId = orgBAdmin.id;

    const manager = await prisma.user.create({
      data: {
        email: "manager-a@audit-e2e.ro",
        passwordHash: "unused",
        firstName: "Manager",
        lastName: "A",
        avatarInitials: "MA",
        role: "PUBLISHING_MANAGER",
        status: "ACTIVE",
        organization_id: orgA.id,
      },
    });
    publishingManagerId = manager.id;

    sysAdminToken = await makeSessionToken({
      userId: sysAdminId,
      email: sysAdmin.email,
      role: "SYSTEM_ADMINISTRATOR",
      organizationId: null,
    });
    orgAAdminToken = await makeSessionToken({
      userId: orgAAdminId,
      email: orgAAdmin.email,
      role: "ORG_ADMIN",
      organizationId: orgA.id,
    });
    publishingManagerToken = await makeSessionToken({
      userId: publishingManagerId,
      email: manager.email,
      role: "PUBLISHING_MANAGER",
      organizationId: orgA.id,
    });

    const rowA = await prisma.auditLog.create({
      data: {
        organization_id: orgA.id,
        actor_id: orgAAdminId,
        action: "listing.transition",
        entity: "Listing",
        entityId: "listing-a-1",
        before: { status: "PENDING_APPROVAL" },
        after: { status: "APPROVED" },
      },
    });
    logOrgA = rowA.id;

    const rowB = await prisma.auditLog.create({
      data: {
        organization_id: orgB.id,
        actor_id: orgBAdminId,
        action: "user.invite",
        entity: "User",
        entityId: "user-b-1",
      },
    });
    logOrgB = rowB.id;

    const rowSystem = await prisma.auditLog.create({
      data: {
        organization_id: orgA.id,
        actor_id: null,
        action: "ota.sync_error",
        entity: "OtaSync",
        entityId: "ota-a-1",
      },
    });
    logSystem = rowSystem.id;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { organization_id: { in: [orgA.id, orgB.id] } } });
    await prisma.userSession.deleteMany({
      where: { user_id: { in: [sysAdminId, orgAAdminId, orgBAdminId, publishingManagerId] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [sysAdminId, orgAAdminId, orgBAdminId, publishingManagerId] } },
    });
    await prisma.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
    await app.close();
  });

  it("scopes ORG_ADMIN to their own org, even if organizationId is passed", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/audit")
      .query({ organizationId: orgB.id })
      .set("Authorization", `Bearer ${orgAAdminToken}`);
    expect(res.status).toBe(200);
    expect(
      res.body.data.every((row: { organization_id: string }) => row.organization_id === orgA.id),
    ).toBe(true);
    expect(res.body.data.some((row: { id: string }) => row.id === logOrgB)).toBe(false);
  });

  it("lets SYSTEM_ADMINISTRATOR see every org when organizationId is omitted", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/audit")
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(res.status).toBe(200);
    const ids = res.body.data.map((row: { id: string }) => row.id);
    expect(ids).toEqual(expect.arrayContaining([logOrgA, logOrgB]));
  });

  it("lets SYSTEM_ADMINISTRATOR narrow to one org via organizationId", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/audit")
      .query({ organizationId: orgB.id })
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(res.status).toBe(200);
    expect(
      res.body.data.every((row: { organization_id: string }) => row.organization_id === orgB.id),
    ).toBe(true);
  });

  it("filters by entity and actor", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/audit")
      .query({ entity: "Listing", actor: orgAAdminId })
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((row: { id: string }) => row.id)).toEqual([logOrgA]);
  });

  it("returns 404 for GET /:id when the row belongs to another org", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/audit/${logOrgB}`)
      .set("Authorization", `Bearer ${orgAAdminToken}`);
    expect(res.status).toBe(404);
  });

  it("returns 200 for GET /:id when SYSTEM_ADMINISTRATOR requests any org's row", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/audit/${logOrgB}`)
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(logOrgB);
  });

  it("returns 403 for a role that is neither SYSTEM_ADMINISTRATOR nor ORG_ADMIN", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/audit")
      .set("Authorization", `Bearer ${publishingManagerToken}`);
    expect(res.status).toBe(403);
  });

  it("rows carry the actor and organization names", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/audit/${logOrgA}`)
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.actor).toEqual({
      id: orgAAdminId,
      name: "Admin A",
      email: "admin-a@audit-e2e.ro",
      role: "ORG_ADMIN",
    });
    expect(res.body.data.organization).toEqual({ id: orgA.id, name: "Audit E2E Org A" });

    const list = await request(app.getHttpServer())
      .get("/api/audit")
      .query({ organizationId: orgB.id })
      .set("Authorization", `Bearer ${sysAdminToken}`);
    const rowB = list.body.data.find((row: { id: string }) => row.id === logOrgB);
    expect(rowB.actor.name).toBe("Admin B");
    expect(rowB.organization.name).toBe("Audit E2E Org B");
  });

  it("filters by exact action", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/audit")
      .query({ action: "user.invite", organizationId: orgB.id })
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((row: { id: string }) => row.id)).toEqual([logOrgB]);
  });

  it("filters by actor role", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/audit")
      .query({ role: "ORG_ADMIN" })
      .set("Authorization", `Bearer ${orgAAdminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((row: { id: string }) => row.id)).toEqual([logOrgA]);
  });

  it("role=SYSTEM returns only rows without an actor", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/audit")
      .query({ role: "SYSTEM" })
      .set("Authorization", `Bearer ${orgAAdminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ id: logSystem, actor: null, actor_id: null });
    expect(res.body.data[0].organization.name).toBe("Audit E2E Org A");
  });

  it("rejects an unknown role with 400 VALIDATION_ERROR", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/audit")
      .query({ role: "ROOT" })
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });
});

import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";

const PASSWORD = "Password123!";

describe("Organizations (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sysAdminToken: string;
  let orgAdminAToken: string;
  let orgA: { id: string };
  let orgB: { id: string };
  let sysAdminUserId: string;
  let orgAdminUserId: string;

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
    const crypto = app.get(CryptoService);
    const passwordHash = await crypto.hashPassword(PASSWORD);

    orgA = await prisma.organization.create({
      data: {
        name: "Org A",
        cui: "ROE2EA",
        legalForm: "SRL",
        registrationNumber: "J1/1/2020",
        address: "Str A",
        city: "Cluj-Napoca",
        county: "Cluj",
        contactEmail: "a@e2e.ro",
        contactPhone: "+40700000001",
        website: "",
        subdomain: "e2e-org-a",
        plan: "Basic",
        maxUsers: 100,
        currentUserCount: 1,
        maxProperties: -1,
        maxListingsPerProperty: 50,
        status: "ACTIVE",
        billingEmail: "billing-a@e2e.ro",
        renewalDate: new Date("2026-01-01"),
        billingStatus: "UP_TO_DATE",
        internalNotes: "",
      },
    });
    orgB = await prisma.organization.create({
      data: {
        name: "Org B",
        cui: "ROE2EB",
        legalForm: "SRL",
        registrationNumber: "J1/2/2020",
        address: "Str B",
        city: "Cluj-Napoca",
        county: "Cluj",
        contactEmail: "b@e2e.ro",
        contactPhone: "+40700000002",
        website: "",
        subdomain: "e2e-org-b",
        plan: "Pro",
        maxUsers: 300,
        currentUserCount: 0,
        maxProperties: -1,
        maxListingsPerProperty: 50,
        status: "ACTIVE",
        billingEmail: "billing-b@e2e.ro",
        renewalDate: new Date("2026-01-01"),
        billingStatus: "UP_TO_DATE",
        internalNotes: "",
      },
    });

    const sysAdmin = await prisma.user.create({
      data: {
        email: "sysadmin@e2e.ro",
        passwordHash,
        firstName: "Sys",
        lastName: "Admin",
        avatarInitials: "SA",
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
        organization_id: null,
      },
    });
    sysAdminUserId = sysAdmin.id;

    const orgAdminA = await prisma.user.create({
      data: {
        email: "orgadmin-a@e2e.ro",
        passwordHash,
        firstName: "Org",
        lastName: "AdminA",
        avatarInitials: "OA",
        role: "ORG_ADMIN",
        status: "ACTIVE",
        organization_id: orgA.id,
      },
    });
    orgAdminUserId = orgAdminA.id;

    const sysLogin = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: "sysadmin@e2e.ro", password: PASSWORD });
    sysAdminToken = sysLogin.body.token;

    const orgAdminLogin = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: "orgadmin-a@e2e.ro", password: PASSWORD });
    orgAdminAToken = orgAdminLogin.body.token;
  });

  afterAll(async () => {
    await prisma.userSession.deleteMany({
      where: { user_id: { in: [sysAdminUserId, orgAdminUserId] } },
    });
    await prisma.refreshToken.deleteMany({
      where: { user_id: { in: [sysAdminUserId, orgAdminUserId] } },
    });
    await prisma.user.deleteMany({ where: { id: { in: [sysAdminUserId, orgAdminUserId] } } });
    await prisma.tenantBranding.deleteMany({
      where: { organization_id: { in: [orgA.id, orgB.id] } },
    });
    await prisma.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
    await app.close();
  });

  it("lets SYSTEM_ADMINISTRATOR list all organizations with derived fields", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/organizations")
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    const a = res.body.find((o: { id: string }) => o.id === orgA.id);
    expect(a.totalUsers).toBe(1);
    expect(a.superUser.email).toBe("orgadmin-a@e2e.ro");
    expect(a.branding.organizationId).toBe(orgA.id);
  });

  it("blocks ORG_ADMIN from listing all organizations", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/organizations")
      .set("Authorization", `Bearer ${orgAdminAToken}`);
    expect(res.status).toBe(403);
  });

  it("lets ORG_ADMIN read their own organization", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/organizations/${orgA.id}`)
      .set("Authorization", `Bearer ${orgAdminAToken}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(orgA.id);
  });

  it("blocks ORG_ADMIN from reading another organization", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/organizations/${orgB.id}`)
      .set("Authorization", `Bearer ${orgAdminAToken}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");
  });

  it("lets ORG_ADMIN patch an unlocked field on their own org", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/organizations/${orgA.id}`)
      .set("Authorization", `Bearer ${orgAdminAToken}`)
      .send({ contactPhone: "+40711111111" });
    expect(res.status).toBe(200);
    expect(res.body.contactPhone).toBe("+40711111111");
  });

  it("rejects ORG_ADMIN patching a locked field with 403 LOCKED_FIELD", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/organizations/${orgA.id}`)
      .set("Authorization", `Bearer ${orgAdminAToken}`)
      .send({ maxUsers: 500 });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("LOCKED_FIELD");
  });

  it("lets SYSTEM_ADMINISTRATOR patch a locked field", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/organizations/${orgA.id}`)
      .set("Authorization", `Bearer ${sysAdminToken}`)
      .send({ maxUsers: 250 });
    expect(res.status).toBe(200);
    expect(res.body.maxUsers).toBe(250);
  });

  it("defaults maxUsers from plan on create when omitted, and soft-deletes on DELETE", async () => {
    const create = await request(app.getHttpServer())
      .post("/api/organizations")
      .set("Authorization", `Bearer ${sysAdminToken}`)
      .send({
        name: "Org C",
        cui: "ROE2EC",
        legalForm: "SRL",
        registrationNumber: "J1/3/2020",
        address: "Str C",
        city: "Cluj-Napoca",
        county: "Cluj",
        contactEmail: "c@e2e.ro",
        contactPhone: "+40700000003",
        website: "",
        subdomain: "e2e-org-c",
        plan: "Enterprise",
        billingEmail: "billing-c@e2e.ro",
        renewalDate: "2026-01-01",
      });
    expect(create.status).toBe(201);
    expect(create.body.maxUsers).toBe(1000);
    const newId = create.body.id as string;

    const del = await request(app.getHttpServer())
      .delete(`/api/organizations/${newId}`)
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(del.status).toBe(204);

    const list = await request(app.getHttpServer())
      .get("/api/organizations")
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(list.body.some((o: { id: string }) => o.id === newId)).toBe(false);

    await prisma.tenantBranding.deleteMany({ where: { organization_id: newId } });
    await prisma.organization.delete({ where: { id: newId } });
  });
});

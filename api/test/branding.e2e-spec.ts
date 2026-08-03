import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";

const PASSWORD = "Password123!";

describe("Branding (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let demoOrgId: string;
  let secondOrgId: string;
  let secondAdminId: string;
  let secondAdminEmail: string;

  let orgAdminToken: string;
  let sysAdminToken: string;
  let agentToken: string;
  let secondAdminToken: string;

  async function loginAs(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email, password: PASSWORD });
    if (res.status === 409) {
      // A prior test run (or another e2e suite) left an active session — override it.
      const override = await request(app.getHttpServer())
        .post("/api/auth/confirm-session-override")
        .send({ confirmToken: res.body.confirmToken });
      return override.body.token as string;
    }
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
    const crypto = app.get(CryptoService);

    const demoOrg = await prisma.organization.findUniqueOrThrow({ where: { subdomain: "demo" } });
    demoOrgId = demoOrg.id;

    // A second org + its own ORG_ADMIN + branding row, used only for mutation
    // and cross-tenant tests so the shared seeded demo branding stays untouched.
    const suffix = Date.now();
    const secondOrg = await prisma.organization.create({
      data: {
        name: "Second Test Org SRL",
        cui: `RO${suffix}`,
        legalForm: "SRL",
        registrationNumber: "J40/9999/2026",
        address: "Str. Test 2",
        city: "Cluj",
        county: "Cluj",
        contactEmail: "contact@second-test.ro",
        contactPhone: "+40700000001",
        website: "https://second-test.ro",
        subdomain: `second-test-${suffix}`,
        billingEmail: "billing@second-test.ro",
        renewalDate: new Date("2027-01-01T00:00:00.000Z"),
        status: "ACTIVE",
      },
    });
    secondOrgId = secondOrg.id;

    const passwordHash = await crypto.hashPassword(PASSWORD);
    secondAdminEmail = `second-admin-${suffix}@demo.ro`;
    const secondAdmin = await prisma.user.create({
      data: {
        email: secondAdminEmail,
        passwordHash,
        firstName: "Second",
        lastName: "Admin",
        avatarInitials: "SA",
        role: "ORG_ADMIN",
        status: "ACTIVE",
        organization_id: secondOrgId,
      },
    });
    secondAdminId = secondAdmin.id;

    await prisma.tenantBranding.create({
      data: {
        organization_id: secondOrgId,
        slug: `second-test-${suffix}`,
        organizationName: "Second Test Org SRL",
        logoAltText: "Second Test Org",
        loginImageUrl: "https://cdn.example.com/second/login.jpg",
        loginImageAlt: "Second org login",
        tagline: "Original tagline",
        primaryColor: "#123456",
      },
    });

    orgAdminToken = await loginAs("admin@demo.ro");
    sysAdminToken = await loginAs("sysadmin@demo.ro");
    agentToken = await loginAs("agent@demo.ro");
    secondAdminToken = await loginAs(secondAdminEmail);
  });

  afterAll(async () => {
    await prisma.userSession.deleteMany({ where: { user_id: secondAdminId } });
    await prisma.refreshToken.deleteMany({ where: { user_id: secondAdminId } });
    await prisma.tenantBranding.deleteMany({ where: { organization_id: secondOrgId } });
    await prisma.user.delete({ where: { id: secondAdminId } });
    await prisma.organization.delete({ where: { id: secondOrgId } });

    // Clear sessions left on the shared seeded users so other module e2e
    // suites (which also log in as these accounts) are unaffected.
    for (const email of ["admin@demo.ro", "sysadmin@demo.ro", "agent@demo.ro"]) {
      const seededUser = await prisma.user.findUnique({ where: { email } });
      if (seededUser) {
        await prisma.userSession.deleteMany({ where: { user_id: seededUser.id } });
        await prisma.refreshToken.deleteMany({ where: { user_id: seededUser.id } });
      }
    }
    await app.close();
  });

  it("GET /api/branding/:orgId returns the org's branding for its own ORG_ADMIN", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/branding/${demoOrgId}`)
      .set("Authorization", `Bearer ${orgAdminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.organizationId).toBe(demoOrgId);
    expect(res.body.slug).toBe("demo");
    expect(res.body).not.toHaveProperty("data");
  });

  it("GET /api/branding/:orgId allows any authenticated org role to read their own org's branding", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/branding/${demoOrgId}`)
      .set("Authorization", `Bearer ${agentToken}`);
    expect(res.status).toBe(200);
    expect(res.body.slug).toBe("demo");
  });

  it("GET /api/branding/:orgId returns 403 for a different org", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/branding/${secondOrgId}`)
      .set("Authorization", `Bearer ${orgAdminToken}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");
  });

  it("GET /api/branding/:orgId allows SYSTEM_ADMINISTRATOR to read any org", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/branding/${secondOrgId}`)
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.organizationId).toBe(secondOrgId);
  });

  it("PATCH /api/branding/:orgId updates the caller's own org", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/branding/${secondOrgId}`)
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .send({ tagline: "Updated tagline" });
    expect(res.status).toBe(200);
    expect(res.body.tagline).toBe("Updated tagline");

    const row = await prisma.tenantBranding.findUniqueOrThrow({
      where: { organization_id: secondOrgId },
    });
    expect(row.tagline).toBe("Updated tagline");
  });

  it("PATCH /api/branding/:orgId rejects an ORG_ADMIN patching another org with 403", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/branding/${secondOrgId}`)
      .set("Authorization", `Bearer ${orgAdminToken}`)
      .send({ tagline: "Hijacked" });
    expect(res.status).toBe(403);
  });

  it("PATCH /api/branding/:orgId rejects a non-admin role with 403 (RolesGuard)", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/branding/${demoOrgId}`)
      .set("Authorization", `Bearer ${agentToken}`)
      .send({ tagline: "Should not apply" });
    expect(res.status).toBe(403);
  });

  it("PATCH /api/branding/:orgId rejects unknown fields with 400", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/branding/${secondOrgId}`)
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .send({ organizationId: "not-allowed" });
    expect(res.status).toBe(400);
  });

  it("GET /api/branding/by-slug/:slug is public and returns the matching org's branding", async () => {
    const res = await request(app.getHttpServer()).get("/api/branding/by-slug/demo");
    expect(res.status).toBe(200);
    expect(res.body.organizationId).toBe(demoOrgId);
  });

  it("GET /api/branding/by-slug/:slug returns the sane default for an unknown slug, with no auth", async () => {
    const res = await request(app.getHttpServer()).get(
      "/api/branding/by-slug/no-such-tenant-exists",
    );
    expect(res.status).toBe(200);
    expect(res.body.organizationId).toBe("default");
    expect(res.body.slug).toBe("default");
  });
});

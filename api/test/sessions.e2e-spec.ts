import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";

const PASSWORD = "Password123!";
const SUFFIX = "sessions-e2e";

describe("Sessions (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orgId: string;
  let adminId: string;
  let adminToken: string;
  let multiId: string;
  let singleId: string;
  let singleToken: string;
  let singleSid: string;
  let multiSessionA: string;
  let multiSessionB: string;
  let multiSessionInactive: string;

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

    const org = await prisma.organization.upsert({
      where: { subdomain: SUFFIX },
      update: {},
      create: {
        name: "Sessions E2E SRL",
        cui: `RO${SUFFIX}`,
        legalForm: "SRL",
        registrationNumber: "J40/9999/2026",
        address: "Str. Test 1",
        city: "Bucharest",
        county: "Bucharest",
        contactEmail: `contact@${SUFFIX}.ro`,
        contactPhone: "+40700000001",
        website: `https://${SUFFIX}.ro`,
        subdomain: SUFFIX,
        billingEmail: `billing@${SUFFIX}.ro`,
        renewalDate: new Date("2027-01-01T00:00:00.000Z"),
      },
    });
    orgId = org.id;

    const admin = await prisma.user.upsert({
      where: { email: `admin@${SUFFIX}.ro` },
      update: { passwordHash, status: "ACTIVE" },
      create: {
        email: `admin@${SUFFIX}.ro`,
        passwordHash,
        firstName: "Sys",
        lastName: "Admin",
        avatarInitials: "SA",
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
        organization_id: null,
      },
    });
    adminId = admin.id;

    const multi = await prisma.user.upsert({
      where: { email: `multi@${SUFFIX}.ro` },
      update: { passwordHash, status: "ACTIVE" },
      create: {
        email: `multi@${SUFFIX}.ro`,
        passwordHash,
        firstName: "Multi",
        lastName: "Device",
        avatarInitials: "MD",
        role: "AGENT",
        status: "ACTIVE",
        organization_id: orgId,
      },
    });
    multiId = multi.id;

    const single = await prisma.user.upsert({
      where: { email: `single@${SUFFIX}.ro` },
      update: { passwordHash, status: "ACTIVE" },
      create: {
        email: `single@${SUFFIX}.ro`,
        passwordHash,
        firstName: "Single",
        lastName: "Device",
        avatarInitials: "SD",
        role: "AGENT",
        status: "ACTIVE",
        organization_id: orgId,
      },
    });
    singleId = single.id;
  });

  afterAll(async () => {
    const ids = [adminId, multiId, singleId];
    await prisma.notification.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.userSession.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.refreshToken.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.organization.delete({ where: { id: orgId } });
    await app.close();
  });

  beforeEach(async () => {
    const ids = [adminId, multiId, singleId];
    await prisma.notification.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.userSession.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.refreshToken.deleteMany({ where: { user_id: { in: ids } } });

    const adminLogin = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: `admin@${SUFFIX}.ro`, password: PASSWORD });
    adminToken = adminLogin.body.token as string;

    const singleLogin = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: `single@${SUFFIX}.ro`, password: PASSWORD });
    singleToken = singleLogin.body.token as string;
    const singleSessions = await prisma.userSession.findMany({ where: { user_id: singleId } });
    singleSid = singleSessions[0].id;

    const [a, b, inactive] = await Promise.all([
      prisma.userSession.create({
        data: {
          user_id: multiId,
          organization_id: orgId,
          deviceType: "desktop",
          browser: "Chrome",
          os: "Windows",
          ipAddress: "1.1.1.1",
          location: "Bucharest, RO",
        },
      }),
      prisma.userSession.create({
        data: {
          user_id: multiId,
          organization_id: orgId,
          deviceType: "mobile",
          browser: "Safari",
          os: "iOS",
          ipAddress: "2.2.2.2",
          location: "Cluj, RO",
          isSuspicious: true,
          suspiciousReason: "New device",
        },
      }),
      prisma.userSession.create({
        data: {
          user_id: multiId,
          organization_id: orgId,
          deviceType: "desktop",
          browser: "Firefox",
          os: "Linux",
          ipAddress: "3.3.3.3",
          location: "Iasi, RO",
          isActive: false,
          terminatedAt: new Date(),
        },
      }),
    ]);
    multiSessionA = a.id;
    multiSessionB = b.id;
    multiSessionInactive = inactive.id;
  });

  it("GET /api/sessions returns only active sessions with the frontend UserSession shape", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/sessions")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const ids = res.body.map((s: { sessionId: string }) => s.sessionId);
    expect(ids).toEqual(expect.arrayContaining([multiSessionA, multiSessionB, singleSid]));
    expect(ids).not.toContain(multiSessionInactive);

    const found = res.body.find((s: { sessionId: string }) => s.sessionId === multiSessionA);
    expect(found).toMatchObject({
      userId: multiId,
      userEmail: `multi@${SUFFIX}.ro`,
      userName: "Multi Device",
      userRole: "AGENT",
      organizationId: orgId,
      deviceType: "desktop",
      isSuspicious: false,
    });
  });

  it("rejects GET /api/sessions for a non-sysadmin with 403", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/sessions")
      .set("Authorization", `Bearer ${singleToken}`);
    expect(res.status).toBe(403);
  });

  it("GET /api/sessions/concurrent groups only users with 2+ active sessions", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/sessions/concurrent")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ userId: multiId, sessionCount: 2, isFlagged: true });
  });

  it("allows a user to terminate their own session (self-service)", async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/sessions/${singleSid}`)
      .set("Authorization", `Bearer ${singleToken}`);
    expect(res.status).toBe(204);

    const row = await prisma.userSession.findUnique({ where: { id: singleSid } });
    expect(row?.isActive).toBe(false);
  });

  it("rejects a non-admin terminating someone else's session with 403", async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/sessions/${multiSessionA}`)
      .set("Authorization", `Bearer ${singleToken}`);
    expect(res.status).toBe(403);
  });

  it("returns 404 terminating an unknown session id", async () => {
    const res = await request(app.getHttpServer())
      .delete("/api/sessions/does-not-exist")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it("DELETE /api/sessions/user/:userId terminates every active session for that user", async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/sessions/user/${multiId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(res.status).toBe(204);

    const remaining = await prisma.userSession.count({
      where: { user_id: multiId, isActive: true },
    });
    expect(remaining).toBe(0);
  });

  it("rejects DELETE /api/sessions/user/:userId for a non-sysadmin with 403", async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/sessions/user/${multiId}`)
      .set("Authorization", `Bearer ${singleToken}`);
    expect(res.status).toBe(403);
  });

  it("returns 404 for DELETE /api/sessions/user/:userId with an unknown user id", async () => {
    const res = await request(app.getHttpServer())
      .delete("/api/sessions/user/does-not-exist")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it("POST /api/sessions/user/:userId/notify creates a notification without terminating sessions", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/sessions/user/${singleId}/notify`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(res.status).toBe(204);

    const notification = await prisma.notification.findFirst({ where: { user_id: singleId } });
    expect(notification?.type).toBe("GENERIC");

    const row = await prisma.userSession.findUnique({ where: { id: singleSid } });
    expect(row?.isActive).toBe(true);
  });

  it("returns 404 notifying an unknown user id", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/sessions/user/does-not-exist/notify")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });
});

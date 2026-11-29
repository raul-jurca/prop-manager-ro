import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";

const PASSWORD = "Password123!";
const SUFFIX = "auth-e2e";
const EMAIL = `owner@${SUFFIX}.ro`;

function refreshCookie(res: request.Response): string | undefined {
  const raw = res.headers["set-cookie"] as unknown as string[] | undefined;
  return raw?.find((c) => c.startsWith("refresh_token="));
}

describe("Auth (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orgId: string;
  let userId: string;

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
    const passwordHash = await app.get(CryptoService).hashPassword(PASSWORD);

    const org = await prisma.organization.upsert({
      where: { subdomain: SUFFIX },
      update: { status: "ACTIVE" },
      create: {
        name: "Auth E2E SRL",
        cui: `RO${SUFFIX}`,
        legalForm: "SRL",
        registrationNumber: "J40/9998/2026",
        address: "Str. Test 2",
        city: "Cluj-Napoca",
        county: "Cluj",
        contactEmail: `contact@${SUFFIX}.ro`,
        contactPhone: "+40700000002",
        website: `https://${SUFFIX}.ro`,
        subdomain: SUFFIX,
        billingEmail: `billing@${SUFFIX}.ro`,
        renewalDate: new Date("2027-01-01T00:00:00.000Z"),
        status: "ACTIVE",
      },
    });
    orgId = org.id;

    const user = await prisma.user.upsert({
      where: { email: EMAIL },
      update: { passwordHash, status: "ACTIVE" },
      create: {
        email: EMAIL,
        passwordHash,
        firstName: "Auth",
        lastName: "Owner",
        avatarInitials: "AO",
        role: "OWNER",
        status: "ACTIVE",
        organization_id: orgId,
      },
    });
    userId = user.id;

    await prisma.userSession.deleteMany({ where: { user_id: userId } });
    await prisma.refreshToken.deleteMany({ where: { user_id: userId } });
  });

  afterAll(async () => {
    // Guard: an undefined id in a Prisma `where` means "no filter" — never wipe whole tables.
    if (userId) {
      await prisma.userSession.deleteMany({ where: { user_id: userId } });
      await prisma.refreshToken.deleteMany({ where: { user_id: userId } });
      await prisma.user.delete({ where: { id: userId } });
    }
    if (orgId) {
      await prisma.organization.delete({ where: { id: orgId } });
    }
    await app?.close();
  });

  it("GET /api/auth/me without a token returns 401 UNAUTHENTICATED", async () => {
    const res = await request(app.getHttpServer()).get("/api/auth/me");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  it("login → me → refresh → logout → terminated session", async () => {
    const server = app.getHttpServer();

    const login = await request(server)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD });
    expect(login.status).toBe(200);
    const cookie = refreshCookie(login);
    expect(cookie).toBeDefined();
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Path=/api/auth");
    expect(cookie).toContain("SameSite=Lax");
    const accessToken = login.body.token as string;

    const me = await request(server)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(me.status).toBe(200);
    expect(Object.keys(me.body).sort()).toEqual(["organization", "user"]);
    expect(me.body.user).toMatchObject({
      id: userId,
      email: EMAIL,
      name: "Auth Owner",
      role: "OWNER",
      organization_id: orgId,
    });
    expect(me.body.user).not.toHaveProperty("passwordHash");
    expect(me.body.organization).toEqual({
      id: orgId,
      name: "Auth E2E SRL",
      cui: `RO${SUFFIX}`,
      city: "Cluj-Napoca",
      subdomain: SUFFIX,
      plan: "Basic",
      status: "ACTIVE",
    });

    const refresh = await request(server)
      .post("/api/auth/refresh")
      .set("Cookie", (cookie as string).split(";")[0])
      .send({});
    expect(refresh.status).toBe(200);
    const refreshedToken = refresh.body.token as string;
    expect(typeof refreshedToken).toBe("string");
    expect(refreshCookie(refresh)).toBeDefined();

    const meAfterRefresh = await request(server)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${refreshedToken}`);
    expect(meAfterRefresh.status).toBe(200);
    expect(meAfterRefresh.body.user.id).toBe(userId);

    const logout = await request(server)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${refreshedToken}`);
    expect(logout.status).toBe(204);

    const meAfterLogout = await request(server)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(meAfterLogout.status).toBe(401);
    expect(meAfterLogout.body).toEqual({ message: "SESSION_TERMINATED" });
  });

  it("refresh with a cookie revoked by a session override is SESSION_TERMINATED and keeps the new session", async () => {
    const server = app.getHttpServer();
    await prisma.userSession.deleteMany({ where: { user_id: userId } });
    await prisma.refreshToken.deleteMany({ where: { user_id: userId } });

    const first = await request(server)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD });
    expect(first.status).toBe(200);
    const oldCookie = (refreshCookie(first) as string).split(";")[0];

    const conflict = await request(server)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD });
    expect(conflict.status).toBe(409);
    const override = await request(server)
      .post("/api/auth/confirm-session-override")
      .send({ confirmToken: conflict.body.confirmToken as string });
    expect(override.status).toBe(200);
    const newToken = override.body.token as string;
    const newCookie = (refreshCookie(override) as string).split(";")[0];

    // The displaced tab's access token expired, so it replays its (revoked) cookie.
    const stale = await request(server).post("/api/auth/refresh").set("Cookie", oldCookie).send({});
    expect(stale.status).toBe(401);
    expect(stale.body).toEqual({ message: "SESSION_TERMINATED" });

    // Not treated as theft: the session that took over is still alive.
    const me = await request(server).get("/api/auth/me").set("Authorization", `Bearer ${newToken}`);
    expect(me.status).toBe(200);
    const refresh = await request(server)
      .post("/api/auth/refresh")
      .set("Cookie", newCookie)
      .send({});
    expect(refresh.status).toBe(200);
  });
});

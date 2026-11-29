import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import type { Socket } from "socket.io-client";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { MailService } from "../src/mail/mail.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { connectAuthed, nextEvent, sessionIdOf } from "./realtime-helpers";

const OLD_PASSWORD = "Password123!";
const NEW_PASSWORD = "N3w-Secure!Pass";
const SUFFIX = "password-reset-e2e";
const EMAIL = `owner@${SUFFIX}.ro`;

function refreshCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"] as unknown as string[] | undefined;
  const cookie = raw?.find((c) => c.startsWith("refresh_token="));
  if (!cookie) {
    throw new Error("no refresh_token cookie");
  }
  return cookie.split(";")[0];
}

describe("Password reset (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sendPasswordReset: jest.SpyInstance;
  let orgId: string;
  let userId: string;
  let socket: Socket | undefined;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.listen(0);

    prisma = app.get(PrismaService);
    sendPasswordReset = jest.spyOn(app.get(MailService), "sendPasswordReset");
    const passwordHash = await app.get(CryptoService).hashPassword(OLD_PASSWORD);

    const org = await prisma.organization.upsert({
      where: { subdomain: SUFFIX },
      update: { status: "ACTIVE" },
      create: {
        name: "Password Reset E2E SRL",
        cui: `RO${SUFFIX}`,
        legalForm: "SRL",
        registrationNumber: "J40/9996/2026",
        address: "Str. Test 4",
        city: "Brasov",
        county: "Brasov",
        contactEmail: `contact@${SUFFIX}.ro`,
        contactPhone: "+40700000004",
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
        firstName: "Reset",
        lastName: "Owner",
        avatarInitials: "RO",
        role: "OWNER",
        status: "ACTIVE",
        organization_id: orgId,
      },
    });
    userId = user.id;
    await prisma.userSession.deleteMany({ where: { user_id: userId } });
    await prisma.refreshToken.deleteMany({ where: { user_id: userId } });
    await prisma.passwordResetToken.deleteMany({ where: { user_id: userId } });
  });

  afterAll(async () => {
    socket?.disconnect();
    // Guard: an undefined id in a Prisma `where` means "no filter" — never wipe whole tables.
    if (userId) {
      await prisma.auditLog.deleteMany({ where: { actor_id: userId } });
      await prisma.passwordResetToken.deleteMany({ where: { user_id: userId } });
      await prisma.userSession.deleteMany({ where: { user_id: userId } });
      await prisma.refreshToken.deleteMany({ where: { user_id: userId } });
      await prisma.user.delete({ where: { id: userId } });
    }
    if (orgId) {
      await prisma.auditLog.deleteMany({ where: { organization_id: orgId } });
      await prisma.organization.delete({ where: { id: orgId } });
    }
    await app?.close();
  });

  /** Requests a reset for EMAIL and returns the token from the captured mail link. */
  async function requestResetToken(): Promise<string> {
    sendPasswordReset.mockClear();
    const res = await request(app.getHttpServer())
      .post("/api/auth/reset-password")
      .send({ email: EMAIL });
    expect(res.status).toBe(204);
    expect(sendPasswordReset).toHaveBeenCalledTimes(1);
    const [to, { resetUrl }] = sendPasswordReset.mock.calls[0] as [string, { resetUrl: string }];
    expect(to).toBe(EMAIL);
    const token = new URL(resetUrl).searchParams.get("token");
    expect(token).toBeTruthy();
    return token as string;
  }

  it("answers 204 for an unknown email and sends no mail", async () => {
    sendPasswordReset.mockClear();
    const res = await request(app.getHttpServer())
      .post("/api/auth/reset-password")
      .send({ email: `nobody@${SUFFIX}.ro` });
    expect(res.status).toBe(204);
    expect(sendPasswordReset).not.toHaveBeenCalled();
  });

  it("rejects a weak password with 400 VALIDATION_ERROR and keeps the token usable", async () => {
    const token = await requestResetToken();
    const res = await request(app.getHttpServer())
      .post("/api/auth/reset-password/confirm")
      .send({ token, newPassword: "weak" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");

    const row = await prisma.passwordResetToken.findFirst({
      where: { user_id: userId },
      orderBy: { created_at: "desc" },
    });
    expect(row?.usedAt).toBeNull();
  });

  it("a confirmed reset ends every session (HTTP and socket) and swaps the password", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: OLD_PASSWORD });
    expect(login.status).toBe(200);
    const accessToken = login.body.token as string;
    const cookie = refreshCookie(login);

    socket = await connectAuthed(app, accessToken);
    const terminated = nextEvent<{ sessionId: string; reason: string }>(
      socket,
      "session:terminated",
    );
    const dropped = nextEvent<string>(socket, "disconnect");

    const token = await requestResetToken();
    const confirm = await request(app.getHttpServer())
      .post("/api/auth/reset-password/confirm")
      .send({ token, newPassword: NEW_PASSWORD });
    expect(confirm.status).toBe(204);

    await expect(terminated).resolves.toEqual({
      sessionId: sessionIdOf(accessToken),
      reason: "PASSWORD_RESET",
    });
    await expect(dropped).resolves.toBe("io server disconnect");

    const refresh = await request(app.getHttpServer())
      .post("/api/auth/refresh")
      .set("Cookie", cookie)
      .send({});
    expect(refresh.status).toBe(401);
    expect(refresh.body.message).toBe("SESSION_TERMINATED");

    const me = await request(app.getHttpServer())
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(me.status).toBe(401);
    expect(me.body.message).toBe("SESSION_TERMINATED");

    const oldLogin = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: OLD_PASSWORD });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: NEW_PASSWORD });
    expect(newLogin.status).toBe(200);
    expect(Object.keys(newLogin.body as object).sort()).toEqual(["expiresAt", "token"]);

    const reuse = await request(app.getHttpServer())
      .post("/api/auth/reset-password/confirm")
      .send({ token, newPassword: "An0ther-Secure!Pass" });
    expect(reuse.status).toBe(401);
  });
});

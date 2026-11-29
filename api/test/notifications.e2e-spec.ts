import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";

const EMAIL = "e2e-notifications@demo.ro";
const OTHER_EMAIL = "e2e-notifications-other@demo.ro";
const PASSWORD = "Password123!";

describe("Notifications (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let userId: string;
  let otherUserId: string;
  let accessToken: string;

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

    const user = await prisma.user.upsert({
      where: { email: EMAIL },
      update: { passwordHash, status: "ACTIVE" },
      create: {
        email: EMAIL,
        passwordHash,
        firstName: "Notif",
        lastName: "Owner",
        avatarInitials: "NO",
        role: "AGENT",
        status: "ACTIVE",
        organization_id: null,
      },
    });
    userId = user.id;

    const other = await prisma.user.upsert({
      where: { email: OTHER_EMAIL },
      update: { passwordHash, status: "ACTIVE" },
      create: {
        email: OTHER_EMAIL,
        passwordHash,
        firstName: "Notif",
        lastName: "Other",
        avatarInitials: "NX",
        role: "AGENT",
        status: "ACTIVE",
        organization_id: null,
      },
    });
    otherUserId = other.id;
  });

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { user_id: { in: [userId, otherUserId] } } });
    await prisma.auditLog.deleteMany({ where: { actor_id: { in: [userId, otherUserId] } } });
    await prisma.userSession.deleteMany({ where: { user_id: { in: [userId, otherUserId] } } });
    await prisma.refreshToken.deleteMany({ where: { user_id: { in: [userId, otherUserId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
    await app.close();
  });

  beforeEach(async () => {
    await prisma.notification.deleteMany({ where: { user_id: { in: [userId, otherUserId] } } });
    await prisma.userSession.deleteMany({ where: { user_id: userId } });
    await prisma.refreshToken.deleteMany({ where: { user_id: userId } });

    const login = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD });
    accessToken = login.body.token as string;

    await prisma.notification.createMany({
      data: [
        {
          user_id: userId,
          organization_id: null,
          type: "GENERIC",
          title: "First",
          body: "b1",
          readAt: new Date(),
        },
        {
          user_id: userId,
          organization_id: null,
          type: "LISTING_APPROVED",
          title: "Second",
          body: "b2",
        },
        {
          user_id: userId,
          organization_id: null,
          type: "LISTING_PUBLISHED",
          title: "Third",
          body: "b3",
        },
      ],
    });
    await prisma.notification.create({
      data: {
        user_id: otherUserId,
        organization_id: null,
        type: "GENERIC",
        title: "Not mine",
        body: "b4",
      },
    });
  });

  it("returns only the caller's notifications with a data/meta envelope", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/notifications")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ total: 3, page: 1, limit: 20, unread: 2 });
    expect(res.body.data).toHaveLength(3);
    expect(res.body.data.every((n: { user_id: string }) => n.user_id === userId)).toBe(true);
  });

  it("filters to unread only with ?unread=1", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/notifications?unread=1")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(2);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.every((n: { readAt: string | null }) => n.readAt === null)).toBe(true);
  });

  it("filters to read only with ?read=1, keeping meta.unread unfiltered", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/notifications?read=1")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ total: 1, page: 1, limit: 20, unread: 2 });
    expect(res.body.data.map((n: { title: string }) => n.title)).toEqual(["First"]);
  });

  it("filters by a comma-separated type list", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/notifications?type=LISTING_RETURNED,GENERIC")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(1);
    expect(res.body.data.map((n: { type: string }) => n.type)).toEqual(["GENERIC"]);

    const both = await request(app.getHttpServer())
      .get("/api/notifications?type=LISTING_APPROVED,LISTING_PUBLISHED&unread=1")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(both.body.meta.total).toBe(2);
  });

  it("rejects an unknown type with 400 VALIDATION_ERROR", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/notifications?type=GENERIC,NOPE")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("rejects unread=1 together with read=1 with 400 VALIDATION_ERROR", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/notifications?unread=1&read=1")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("DELETE /read removes only the caller's read rows", async () => {
    await prisma.notification.updateMany({
      where: { user_id: otherUserId },
      data: { readAt: new Date() },
    });

    const del = await request(app.getHttpServer())
      .delete("/api/notifications/read")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(del.status).toBe(204);

    const mine = await prisma.notification.findMany({ where: { user_id: userId } });
    expect(mine.map((n) => n.title).sort()).toEqual(["Second", "Third"]);
    expect(mine.every((n) => n.readAt === null)).toBe(true);
    expect(await prisma.notification.count({ where: { user_id: otherUserId } })).toBe(1);

    // AuditInterceptor writes fire-and-forget after the response — poll briefly.
    let audited = 0;
    for (let i = 0; i < 20 && audited === 0; i++) {
      audited = await prisma.auditLog.count({
        where: { actor_id: userId, action: "notification.delete_read" },
      });
      if (audited === 0) await new Promise((r) => setTimeout(r, 50));
    }
    expect(audited).toBeGreaterThan(0);
  });

  it("marks a single notification read and returns it raw (not enveloped)", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/notifications?unread=1")
      .set("Authorization", `Bearer ${accessToken}`);
    const target = list.body.data[0].id as string;

    const res = await request(app.getHttpServer())
      .post(`/api/notifications/${target}/read`)
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(target);
    expect(res.body.readAt).not.toBeNull();
  });

  it("returns 404 when marking another user's notification as read", async () => {
    const other = await prisma.notification.findFirstOrThrow({ where: { user_id: otherUserId } });

    const res = await request(app.getHttpServer())
      .post(`/api/notifications/${other.id}/read`)
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(404);
  });

  it("marks all notifications read", async () => {
    const before = await request(app.getHttpServer())
      .get("/api/notifications?unread=1")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(before.body.meta.total).toBe(2);

    const markAll = await request(app.getHttpServer())
      .post("/api/notifications/read-all")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(markAll.status).toBe(204);

    const after = await request(app.getHttpServer())
      .get("/api/notifications?unread=1")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(after.body.meta.total).toBe(0);
  });

  it("deletes a notification", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/notifications")
      .set("Authorization", `Bearer ${accessToken}`);
    const target = list.body.data[0].id as string;

    const del = await request(app.getHttpServer())
      .delete(`/api/notifications/${target}`)
      .set("Authorization", `Bearer ${accessToken}`);
    expect(del.status).toBe(204);

    const after = await request(app.getHttpServer())
      .get("/api/notifications")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(after.body.meta.total).toBe(2);
    expect(after.body.data.find((n: { id: string }) => n.id === target)).toBeUndefined();
  });

  it("rejects an unauthenticated request", async () => {
    const res = await request(app.getHttpServer()).get("/api/notifications");
    expect(res.status).toBe(401);
  });
});

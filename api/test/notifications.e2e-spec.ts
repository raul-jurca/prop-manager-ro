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
    expect(res.body.meta).toEqual({ total: 3, page: 1, limit: 20 });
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

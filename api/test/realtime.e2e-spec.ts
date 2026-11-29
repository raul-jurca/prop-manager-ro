import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import type { Socket } from "socket.io-client";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";
import {
  collect,
  connectAuthed,
  expectRejected,
  listeningPort,
  nextEvent,
  openSocket,
  sessionIdOf,
  waitUntil,
} from "./realtime-helpers";

const PASSWORD = "Password123!";
const SUFFIX = "realtime-e2e";
const email = (local: string): string => `${local}@${SUFFIX}.ro`;

interface SessionUpdated {
  sessionId: string;
  userId: string;
  organizationId: string | null;
  isActive: boolean;
}

describe("Realtime gateway (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orgId: string;
  const userIds: Record<string, string> = {};
  const sockets: Socket[] = [];

  /** Logs in from scratch (no prior session), returning the access token. */
  async function login(local: string): Promise<string> {
    await prisma.userSession.deleteMany({ where: { user_id: userIds[local] } });
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: email(local), password: PASSWORD });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  async function connect(token: string): Promise<Socket> {
    const socket = await connectAuthed(app, token);
    sockets.push(socket);
    return socket;
  }

  function open(token?: string): Socket {
    const socket = openSocket(listeningPort(app), token);
    sockets.push(socket);
    return socket;
  }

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
    const passwordHash = await app.get(CryptoService).hashPassword(PASSWORD);

    const org = await prisma.organization.upsert({
      where: { subdomain: SUFFIX },
      update: { currentUserCount: 4 },
      create: {
        name: "Realtime E2E SRL",
        cui: `RO${SUFFIX}`,
        legalForm: "SRL",
        registrationNumber: "J40/9997/2026",
        address: "Str. Test 3",
        city: "Iasi",
        county: "Iasi",
        contactEmail: `contact@${SUFFIX}.ro`,
        contactPhone: "+40700000003",
        website: `https://${SUFFIX}.ro`,
        subdomain: SUFFIX,
        billingEmail: `billing@${SUFFIX}.ro`,
        renewalDate: new Date("2027-01-01T00:00:00.000Z"),
        status: "ACTIVE",
        currentUserCount: 4,
      },
    });
    orgId = org.id;

    const seeds = [
      { local: "sysadmin", role: "SYSTEM_ADMINISTRATOR", organization_id: null },
      { local: "orgadmin", role: "ORG_ADMIN", organization_id: orgId },
      { local: "manager", role: "PUBLISHING_MANAGER", organization_id: orgId },
      { local: "agent", role: "AGENT", organization_id: orgId },
      { local: "owner", role: "OWNER", organization_id: orgId },
    ] as const;
    for (const seed of seeds) {
      const user = await prisma.user.upsert({
        where: { email: email(seed.local) },
        update: { passwordHash, status: "ACTIVE" },
        create: {
          email: email(seed.local),
          passwordHash,
          firstName: "Realtime",
          lastName: seed.local,
          avatarInitials: "RT",
          role: seed.role,
          status: "ACTIVE",
          organization_id: seed.organization_id,
        },
      });
      userIds[seed.local] = user.id;
    }
  });

  afterEach(() => {
    for (const socket of sockets.splice(0)) {
      socket.disconnect();
    }
  });

  afterAll(async () => {
    // Guard: an undefined id in a Prisma `where` means "no filter" — never wipe whole tables.
    if (orgId) {
      const orgUsers = await prisma.user.findMany({
        where: { organization_id: orgId },
        select: { id: true },
      });
      const ids = [...orgUsers.map((u) => u.id), userIds.sysadmin].filter(Boolean);
      await prisma.listing.deleteMany({ where: { organization_id: orgId } });
      await prisma.property.deleteMany({ where: { organization_id: orgId } });
      await prisma.notification.deleteMany({ where: { user_id: { in: ids } } });
      await prisma.auditLog.deleteMany({
        where: { OR: [{ organization_id: orgId }, { actor_id: { in: ids } }] },
      });
      await prisma.passwordResetToken.deleteMany({ where: { user_id: { in: ids } } });
      await prisma.userSession.deleteMany({ where: { user_id: { in: ids } } });
      await prisma.refreshToken.deleteMany({ where: { user_id: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
      await prisma.organization.delete({ where: { id: orgId } });
    }
    await app?.close();
  });

  it("refuses a handshake without a token", async () => {
    await expect(expectRejected(open())).resolves.toBe("UNAUTHENTICATED");
  });

  it("refuses a handshake with a garbage token", async () => {
    await expect(expectRejected(open("not.a.jwt"))).resolves.toBe("UNAUTHENTICATED");
  });

  it("accepts a valid access token and keeps the socket connected", async () => {
    const token = await login("agent");
    const socket = await connect(token);
    expect(socket.connected).toBe(true);
  });

  it("after logout the session's socket is told and dropped, and the token is refused", async () => {
    const token = await login("agent");
    const socket = await connect(token);
    const terminated = nextEvent<{ sessionId: string; reason: string }>(
      socket,
      "session:terminated",
    );
    const dropped = nextEvent<string>(socket, "disconnect");

    const res = await request(app.getHttpServer())
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(204);

    await expect(terminated).resolves.toEqual({
      sessionId: sessionIdOf(token),
      reason: "LOGOUT",
    });
    await expect(dropped).resolves.toBe("io server disconnect");
    await expect(expectRejected(open(token))).resolves.toBe("SESSION_TERMINATED");
  });

  it("an override pushes session:terminated OVERRIDDEN to the displaced socket and session:updated to sysadmins", async () => {
    const adminSocket = await connect(await login("sysadmin"));
    const updates = collect<SessionUpdated>(adminSocket, "session:updated");

    const tokenA = await login("agent");
    const sidA = sessionIdOf(tokenA);
    const socketA = await connect(tokenA);
    const terminated = nextEvent<{ sessionId: string; reason: string }>(
      socketA,
      "session:terminated",
    );
    const dropped = nextEvent<string>(socketA, "disconnect");

    const conflict = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: email("agent"), password: PASSWORD });
    expect(conflict.status).toBe(409);
    const confirm = await request(app.getHttpServer())
      .post("/api/auth/confirm-session-override")
      .send({ confirmToken: conflict.body.confirmToken as string });
    expect(confirm.status).toBe(200);
    expect(Object.keys(confirm.body as object).sort()).toEqual(["expiresAt", "token"]);
    const sidB = sessionIdOf(confirm.body.token as string);

    await expect(terminated).resolves.toEqual({ sessionId: sidA, reason: "OVERRIDDEN" });
    await expect(dropped).resolves.toBe("io server disconnect");

    const agentId = userIds.agent;
    await waitUntil(() => updates.some((u) => u.sessionId === sidB));
    expect(updates).toEqual(
      expect.arrayContaining([
        { sessionId: sidA, userId: agentId, organizationId: orgId, isActive: true },
        { sessionId: sidA, userId: agentId, organizationId: orgId, isActive: false },
        { sessionId: sidB, userId: agentId, organizationId: orgId, isActive: true },
      ]),
    );

    // The displaced token can no longer open a socket; the new one can.
    await expect(expectRejected(open(tokenA))).resolves.toBe("SESSION_TERMINATED");
    await expect(connect(confirm.body.token as string)).resolves.toBeDefined();
  });

  it("session:updated is only sent to the system room", async () => {
    const orgAdminSocket = await connect(await login("orgadmin"));
    const updates = collect<SessionUpdated>(orgAdminSocket, "session:updated");
    const adminSocket = await connect(await login("sysadmin"));
    const adminUpdates = collect<SessionUpdated>(adminSocket, "session:updated");

    const token = await login("manager");
    await waitUntil(() => adminUpdates.some((u) => u.sessionId === sessionIdOf(token)));
    expect(updates).toEqual([]);
  });

  it("POST /api/sessions/user/:userId/notify pushes notification:new to the target user", async () => {
    const adminToken = await login("sysadmin");
    const agentSocket = await connect(await login("agent"));
    const notification = nextEvent<{ id: string; user_id: string; title: string }>(
      agentSocket,
      "notification:new",
    );

    const res = await request(app.getHttpServer())
      .post(`/api/sessions/user/${userIds.agent}/notify`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({});
    expect(res.status).toBe(204);

    const row = await notification;
    expect(row).toMatchObject({ user_id: userIds.agent, title: "Security notice" });
    const stored = await prisma.notification.findUnique({ where: { id: row.id } });
    expect(stored?.user_id).toBe(userIds.agent);
  });

  it("an ORG_ADMIN invite pushes org:user-count-changed to the org's sockets", async () => {
    const orgAdminToken = await login("orgadmin");
    const agentSocket = await connect(await login("agent"));
    const changed = nextEvent<{
      organizationId: string;
      currentUserCount: number;
      maxUsers: number;
    }>(agentSocket, "org:user-count-changed");

    const res = await request(app.getHttpServer())
      .post("/api/users/invite")
      .set("Authorization", `Bearer ${orgAdminToken}`)
      .send({
        name: "Realtime Invitee",
        email: email(`invitee-${Date.now()}`),
        role: "AGENT",
        organization_id: orgId,
      });
    expect(res.status).toBe(201);

    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    await expect(changed).resolves.toEqual({
      organizationId: orgId,
      currentUserCount: org.currentUserCount,
      maxUsers: org.maxUsers,
    });
  });

  it("a listing transition pushes listing:status-changed to the org room", async () => {
    const managerToken = await login("manager");
    const agentSocket = await connect(await login("agent"));
    const property = await prisma.property.create({
      data: {
        organization_id: orgId,
        owner_id: userIds.owner,
        name: "Realtime Apartment",
        address: "addr",
        city: "Iasi",
        county: "Iasi",
        thumbnailUrl: "https://cdn.example/realtime.jpg",
        propertyType: "Apartament",
      },
    });
    const listing = await prisma.listing.create({
      data: {
        organization_id: orgId,
        property_id: property.id,
        assigned_agent_id: userIds.agent,
        title: "Realtime pending listing",
        status: "PENDING_APPROVAL",
      },
    });
    const changed = nextEvent<{ listingId: string; from: string; to: string }>(
      agentSocket,
      "listing:status-changed",
    );

    const res = await request(app.getHttpServer())
      .post(`/api/approvals/${listing.id}/approve`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({});
    expect(res.status).toBe(200);

    await expect(changed).resolves.toMatchObject({
      listingId: listing.id,
      from: "PENDING_APPROVAL",
      to: "APPROVED",
    });
  });
});

import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Role } from "@prisma/client";
import cookieParser from "cookie-parser";
import type { Socket } from "socket.io-client";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { collect, connectAuthed, nextEvent, waitUntil } from "./realtime-helpers";

const PASSWORD = "Password123!";
const SUFFIX = "e2e-messages";
const OTHER_SUFFIX = "e2e-messages-other";
const email = (local: string): string => `${local}@${SUFFIX}.ro`;

type Local = "sysadmin" | "orgadmin" | "agent" | "agent2" | "owner" | "owner2" | "otheradmin";

interface Participant {
  id: string;
  name: string;
  initials: string;
  role: string;
}

interface MessageBody {
  id: string;
  thread_id: string;
  from_user: Participant;
  body: string;
  created_at: string;
}

interface ThreadBody {
  id: string;
  subject: string;
  property: { id: string; name: string } | null;
  participants: Participant[];
  last_message: MessageBody | null;
  last_message_at: string;
  unread_count: number;
}

describe("Messages (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orgId: string;
  let otherOrgId: string;
  const userIds = {} as Record<Local, string>;
  const tokens = {} as Record<Local, string>;
  const sockets: Socket[] = [];
  // Property A (owner, listing assigned to agent), B (owner2, no listing).
  let propA: string;
  let propB: string;
  let threadId: string;

  const http = () => request(app.getHttpServer());
  const auth = (who: Local) => ({ Authorization: `Bearer ${tokens[who]}` });

  async function login(local: Local): Promise<string> {
    await prisma.userSession.deleteMany({ where: { user_id: userIds[local] } });
    const res = await http()
      .post("/api/auth/login")
      .send({ email: email(local), password: PASSWORD });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  function start(who: Local, body: Record<string, unknown>) {
    return http().post("/api/messages/threads").set(auth(who)).send(body);
  }

  async function listThreads(who: Local) {
    const res = await http().get("/api/messages/threads").set(auth(who));
    expect(res.status).toBe(200);
    return res.body as { data: ThreadBody[]; meta: Record<string, number> };
  }

  async function socketOf(who: Local): Promise<Socket> {
    const socket = await connectAuthed(app, tokens[who]);
    sockets.push(socket);
    return socket;
  }

  const auditCount = (action: string, entityId: string) =>
    prisma.auditLog.count({ where: { action, entityId } });

  async function upsertOrg(subdomain: string): Promise<string> {
    const org = await prisma.organization.upsert({
      where: { subdomain },
      update: {},
      create: {
        name: `${subdomain} SRL`,
        cui: `RO${subdomain}`,
        legalForm: "SRL",
        registrationNumber: "J40/9991/2026",
        address: "Str. Test 1",
        city: "Cluj",
        county: "Cluj",
        contactEmail: `contact@${subdomain}.ro`,
        contactPhone: "+40700000011",
        website: `https://${subdomain}.ro`,
        subdomain,
        billingEmail: `billing@${subdomain}.ro`,
        renewalDate: new Date("2027-01-01T00:00:00.000Z"),
        status: "ACTIVE",
        currentUserCount: 6,
      },
    });
    return org.id;
  }

  async function cleanup(): Promise<void> {
    const orgIds = [orgId, otherOrgId].filter(Boolean);
    if (orgIds.length === 0) return;
    const scope = { organization_id: { in: orgIds } };
    const ids = Object.values(userIds).filter(Boolean);
    // Threads cascade to their messages and participants.
    await prisma.messageThread.deleteMany({ where: scope });
    await prisma.listing.deleteMany({ where: scope });
    await prisma.property.deleteMany({ where: scope });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ organization_id: { in: orgIds } }, { actor_id: { in: ids } }] },
    });
    await prisma.userSession.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.refreshToken.deleteMany({ where: { user_id: { in: ids } } });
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
    orgId = await upsertOrg(SUFFIX);
    otherOrgId = await upsertOrg(OTHER_SUFFIX);
    await cleanup();

    const seeds: Array<{ local: Local; role: Role; org: string | null }> = [
      { local: "sysadmin", role: "SYSTEM_ADMINISTRATOR", org: null },
      { local: "orgadmin", role: "ORG_ADMIN", org: orgId },
      { local: "agent", role: "AGENT", org: orgId },
      { local: "agent2", role: "AGENT", org: orgId },
      { local: "owner", role: "OWNER", org: orgId },
      { local: "owner2", role: "OWNER", org: orgId },
      { local: "otheradmin", role: "ORG_ADMIN", org: otherOrgId },
    ];
    for (const seed of seeds) {
      const user = await prisma.user.upsert({
        where: { email: email(seed.local) },
        update: { passwordHash, status: "ACTIVE", role: seed.role, organization_id: seed.org },
        create: {
          email: email(seed.local),
          passwordHash,
          firstName: "Messages",
          lastName: seed.local,
          avatarInitials: "MS",
          role: seed.role,
          status: "ACTIVE",
          organization_id: seed.org,
        },
      });
      userIds[seed.local] = user.id;
    }

    const property = async (owner_id: string, name: string) =>
      (
        await prisma.property.create({
          data: {
            organization_id: orgId,
            owner_id,
            name,
            address: "Str. Test 1",
            city: "Cluj",
            county: "Cluj",
            thumbnailUrl: "",
            propertyType: "Apartament",
          },
        })
      ).id;
    propA = await property(userIds.owner, "Messages A");
    propB = await property(userIds.owner2, "Messages B");
    await prisma.listing.create({
      data: {
        organization_id: orgId,
        property_id: propA,
        assigned_agent_id: userIds.agent,
        title: "Listing A",
      },
    });

    for (const local of Object.keys(userIds) as Local[]) {
      tokens[local] = await login(local);
    }
  });

  afterEach(() => {
    for (const socket of sockets.splice(0)) {
      socket.disconnect();
    }
  });

  afterAll(async () => {
    if (orgId && otherOrgId) {
      await cleanup();
      await prisma.user.deleteMany({ where: { id: { in: Object.values(userIds) } } });
      await prisma.organization.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
    }
    await app?.close();
  });

  it("an agent starts a thread without recipientId → the owner; message:new reaches participants only", async () => {
    const ownerSocket = await socketOf("owner");
    const outsider = collect(await socketOf("agent2"), "message:new");
    const received = nextEvent<{ threadId: string; message: MessageBody }>(
      ownerSocket,
      "message:new",
    );

    const res = await start("agent", { propertyId: propA, body: "  Hello owner  " });

    expect(res.status).toBe(201);
    const thread = res.body.data as ThreadBody;
    threadId = thread.id;
    expect(thread).toMatchObject({
      subject: "Messages A",
      property: { id: propA, name: "Messages A" },
      unread_count: 0,
      last_message: { body: "Hello owner", from_user: { id: userIds.agent, role: "AGENT" } },
    });
    expect(thread.participants.map((p) => p.id).sort()).toEqual(
      [userIds.agent, userIds.owner].sort(),
    );
    expect(thread.participants.find((p) => p.id === userIds.agent)).toEqual({
      id: userIds.agent,
      name: "Messages agent",
      initials: "MS",
      role: "AGENT",
    });

    const event = await received;
    expect(event.threadId).toBe(threadId);
    expect(event.message).toMatchObject({ thread_id: threadId, body: "Hello owner" });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(outsider).toEqual([]);

    await waitUntil(async () => (await auditCount("message.thread_start", threadId)) === 1);
  });

  it("the owner's list shows the thread with unread_count 1 and meta.unread 1", async () => {
    const page = await listThreads("owner");
    expect(page.meta).toEqual({ total: 1, page: 1, limit: 20, unread: 1 });
    expect(page.data[0]).toMatchObject({ id: threadId, unread_count: 1 });

    const agentPage = await listThreads("agent");
    expect(agentPage.meta.unread).toBe(0);
    expect(agentPage.data[0].unread_count).toBe(0);
  });

  it("a second start by the same agent on the same property reuses the thread", async () => {
    const res = await start("agent", { propertyId: propA, body: "Second note" });
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBe(threadId);

    const messages = await http()
      .get(`/api/messages/threads/${threadId}/messages`)
      .set(auth("owner"));
    expect(messages.status).toBe(200);
    expect(messages.body.meta).toEqual({ total: 2, page: 1, limit: 50 });
    expect((await listThreads("owner")).data[0].unread_count).toBe(2);
  });

  it("mark read → unread_count 0, meta.unread 0, message:read to the reader, audited", async () => {
    const socket = await socketOf("owner");
    const readEvent = nextEvent<{ threadId: string; userId: string; lastReadAt: string }>(
      socket,
      "message:read",
    );

    const res = await http().post(`/api/messages/threads/${threadId}/read`).set(auth("owner"));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ threadId, lastReadAt: expect.any(String) });
    expect(await readEvent).toEqual({
      threadId,
      userId: userIds.owner,
      lastReadAt: res.body.data.lastReadAt,
    });
    const page = await listThreads("owner");
    expect(page.meta.unread).toBe(0);
    expect(page.data[0].unread_count).toBe(0);
    await waitUntil(async () => (await auditCount("message.mark_read", threadId)) === 1);
  });

  it("the owner starts without recipientId → the assigned agent's (same) thread", async () => {
    const res = await start("owner", { propertyId: propA, body: "Owner here" });
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBe(threadId);
    expect(res.body.data.unread_count).toBe(0);
  });

  it("the owner replies; the agent gets message:new and an unread thread; audited with the message id", async () => {
    const agentSocket = await socketOf("agent");
    const received = nextEvent<{ threadId: string; message: MessageBody }>(
      agentSocket,
      "message:new",
    );

    const res = await http()
      .post(`/api/messages/threads/${threadId}/messages`)
      .set(auth("owner"))
      .send({ body: " Reply " });

    expect(res.status).toBe(201);
    const message = res.body.data as MessageBody;
    expect(message).toMatchObject({
      thread_id: threadId,
      body: "Reply",
      from_user: { id: userIds.owner, role: "OWNER" },
    });
    expect((await received).message.id).toBe(message.id);

    const agentPage = await listThreads("agent");
    expect(agentPage.meta.unread).toBe(1);
    expect(agentPage.data[0]).toMatchObject({
      id: threadId,
      unread_count: 2,
      last_message: { id: message.id },
    });
    await waitUntil(async () => (await auditCount("message.send", message.id)) === 1);
  });

  it("pages messages newest first", async () => {
    const first = await http()
      .get(`/api/messages/threads/${threadId}/messages?limit=3`)
      .set(auth("agent"));
    expect(first.body.meta).toEqual({ total: 4, page: 1, limit: 3 });
    expect((first.body.data as MessageBody[]).map((m) => m.body)).toEqual([
      "Reply",
      "Owner here",
      "Second note",
    ]);
    const second = await http()
      .get(`/api/messages/threads/${threadId}/messages?limit=3&page=2`)
      .set(auth("agent"));
    expect((second.body.data as MessageBody[]).map((m) => m.body)).toEqual(["Hello owner"]);
  });

  it.each<Local>(["agent2", "orgadmin", "otheradmin"])(
    "%s (not a participant) gets 404 on get / messages / send / read",
    async (who) => {
      const base = `/api/messages/threads/${threadId}`;
      expect((await http().get(base).set(auth(who))).status).toBe(404);
      expect((await http().get(`${base}/messages`).set(auth(who))).status).toBe(404);
      expect(
        (await http().post(`${base}/messages`).set(auth(who)).send({ body: "x" })).status,
      ).toBe(404);
      expect((await http().post(`${base}/read`).set(auth(who))).status).toBe(404);
      expect((await listThreads(who)).meta.total).toBe(0);
    },
  );

  it("an OWNER cannot start a thread on another owner's property (404) or another org's", async () => {
    expect((await start("owner", { propertyId: propB, body: "Hi" })).status).toBe(404);
    expect((await start("otheradmin", { propertyId: propA, body: "Hi" })).status).toBe(404);
  });

  it("validates the recipient: unrelated → 400, org staff → a new thread, none → 422", async () => {
    const unrelated = await start("owner", {
      propertyId: propA,
      recipientId: userIds.agent2,
      body: "Hi",
    });
    expect(unrelated.status).toBe(400);
    expect(unrelated.body).toMatchObject({
      code: "VALIDATION_ERROR",
      errors: [{ field: "recipientId" }],
    });
    const otherOrg = await start("owner", {
      propertyId: propA,
      recipientId: userIds.otheradmin,
      body: "Hi",
    });
    expect(otherOrg.status).toBe(400);

    const staff = await start("owner", {
      propertyId: propA,
      recipientId: userIds.orgadmin,
      subject: "Contract",
      body: "Question for the admin",
    });
    expect(staff.status).toBe(201);
    expect(staff.body.data.id).not.toBe(threadId);
    expect(staff.body.data.subject).toBe("Contract");

    const none = await start("owner2", { propertyId: propB, body: "Anyone?" });
    expect(none.status).toBe(422);
    expect(none.body.code).toBe("NO_RECIPIENT");
  });

  it("never defaults to an owner who is not ACTIVE (422)", async () => {
    await prisma.user.update({ where: { id: userIds.owner2 }, data: { status: "INACTIVE" } });
    try {
      const res = await start("agent", { propertyId: propB, body: "Hello?" });
      expect(res.status).toBe(422);
      expect(res.body.code).toBe("NO_RECIPIENT");
    } finally {
      await prisma.user.update({ where: { id: userIds.owner2 }, data: { status: "ACTIVE" } });
    }
  });

  it("rejects an empty body and unknown fields (400)", async () => {
    expect(
      (
        await http()
          .post(`/api/messages/threads/${threadId}/messages`)
          .set(auth("owner"))
          .send({ body: "   " })
      ).status,
    ).toBe(400);
    expect((await start("owner", { propertyId: propA, body: "" })).status).toBe(400);
    expect((await start("owner", { propertyId: propA, body: "Hi", extra: 1 })).status).toBe(400);
  });

  it("filters the thread list by property", async () => {
    const res = await http().get(`/api/messages/threads?propertyId=${propB}`).set(auth("owner"));
    expect(res.body.meta.total).toBe(0);
    expect((await listThreads("owner")).meta.total).toBe(2);
    // A query key named like a derived paging getter is ignored, never a 500.
    const odd = await http().get("/api/messages/threads?skip=5").set(auth("owner"));
    expect(odd.status).toBe(200);
    expect(odd.body.meta.total).toBe(2);
  });

  it("does not allow SYSTEM_ADMINISTRATOR, even with ?organizationId= (403)", async () => {
    expect((await http().get("/api/messages/threads").set(auth("sysadmin"))).status).toBe(403);
    const intrude = await http()
      .post(`/api/messages/threads?organizationId=${orgId}`)
      .set(auth("sysadmin"))
      .send({ propertyId: propA, body: "Hi" });
    expect(intrude.status).toBe(403);
    expect(
      (
        await http()
          .get(`/api/messages/threads/${threadId}?organizationId=${orgId}`)
          .set(auth("sysadmin"))
      ).status,
    ).toBe(403);
  });
});

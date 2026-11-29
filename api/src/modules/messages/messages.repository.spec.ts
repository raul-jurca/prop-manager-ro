import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { THREAD_INCLUDE } from "./messages.mapper";
import { MessagesRepository, threadWhere } from "./messages.repository";

const at = (iso: string): Date => new Date(iso);

/** The SQL text and bound values of a tagged `$queryRaw` call. */
function sqlOf(call: unknown[]): { text: string; values: unknown[] } {
  const sql = Prisma.sql(call[0] as TemplateStringsArray, ...call.slice(1));
  return { text: sql.text.replace(/\s+/g, " "), values: sql.values };
}

describe("threadWhere", () => {
  it("filters by participant and optional property", () => {
    expect(threadWhere({ userId: "u1" })).toEqual({
      participants: { some: { user_id: "u1" } },
    });
    expect(threadWhere({ userId: "u1", propertyId: "p1" })).toEqual({
      participants: { some: { user_id: "u1" } },
      property_id: "p1",
    });
  });
});

describe("MessagesRepository", () => {
  const thread = { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn() };
  const message = { findFirst: jest.fn(), findMany: jest.fn(), count: jest.fn() };
  const participantUpdateMany = jest.fn();
  const tx = {
    $queryRaw: jest.fn(),
    messageThread: { findFirst: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
    message: { create: jest.fn() },
    messageThreadParticipant: { updateMany: jest.fn() },
  };
  const prisma = {
    tenant: { messageThread: thread, message },
    messageThreadParticipant: { updateMany: participantUpdateMany },
    $queryRaw: jest.fn(),
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  let repo: MessagesRepository;

  beforeEach(() => {
    jest.clearAllMocks();
    repo = new MessagesRepository(prisma as unknown as PrismaService);
  });

  it("pages the caller's threads newest activity first", async () => {
    thread.findMany.mockResolvedValue([]);
    thread.count.mockResolvedValue(0);
    await repo.findThreadsPage({ userId: "u1" }, 20, 10);
    const where = { participants: { some: { user_id: "u1" } } };
    expect(thread.findMany).toHaveBeenCalledWith({
      where,
      include: THREAD_INCLUDE,
      orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
      skip: 20,
      take: 10,
    });
    expect(thread.count).toHaveBeenCalledWith({ where });
  });

  it("defaults to the ACTIVE agent of the most recently updated listing", async () => {
    const listingFindFirst = jest.fn().mockResolvedValue({ assigned_agent_id: "a1" });
    const withListing = new MessagesRepository({
      ...prisma,
      tenant: { ...prisma.tenant, listing: { findFirst: listingFindFirst } },
    } as unknown as PrismaService);
    expect(await withListing.findLatestListingAgentId("p1")).toBe("a1");
    expect(listingFindFirst).toHaveBeenCalledWith({
      where: { property_id: "p1", assignedAgent: { status: "ACTIVE" } },
      orderBy: [{ updated_at: "desc" }, { id: "desc" }],
      select: { assigned_agent_id: true },
    });
  });

  it("returns participant ids only for a participant", async () => {
    thread.findFirst.mockResolvedValueOnce({
      participants: [{ user_id: "u1" }, { user_id: "u2" }],
    });
    expect(await repo.findParticipantIds("t1", "u1")).toEqual(["u1", "u2"]);
    expect(thread.findFirst).toHaveBeenCalledWith({
      where: { id: "t1", participants: { some: { user_id: "u1" } } },
      select: { participants: { select: { user_id: true } } },
    });
    thread.findFirst.mockResolvedValueOnce(null);
    expect(await repo.findParticipantIds("t1", "u9")).toBeNull();
  });

  it("finds a thread only through the caller's participation", async () => {
    thread.findFirst.mockResolvedValue(null);
    await repo.findThreadForUser("t1", "u1");
    expect(thread.findFirst).toHaveBeenCalledWith({
      where: { id: "t1", participants: { some: { user_id: "u1" } } },
      include: THREAD_INCLUDE,
    });
  });

  it("counts unread per thread with an explicit org filter, skipping empty input", async () => {
    expect(await repo.countUnreadByThread("org1", "u1", [])).toEqual(new Map());
    expect(prisma.$queryRaw).not.toHaveBeenCalled();

    prisma.$queryRaw.mockResolvedValue([{ thread_id: "t1", unread: 2 }]);
    const counts = await repo.countUnreadByThread("org1", "u1", ["t1", "t2"]);
    expect(counts).toEqual(new Map([["t1", 2]]));

    const { text, values } = sqlOf(prisma.$queryRaw.mock.calls[0] as unknown[]);
    expect(text).toContain("m.organization_id = $2");
    expect(text).toContain("m.from_user_id <> $3");
    expect(text).toContain('(p."lastReadAt" IS NULL OR m.created_at > p."lastReadAt")');
    expect(text).toContain("m.thread_id IN ($4,$5)");
    expect(values).toEqual(["u1", "org1", "u1", "t1", "t2"]);
  });

  it("counts the caller's threads with unread messages", async () => {
    prisma.$queryRaw.mockResolvedValue([{ count: 3 }]);
    expect(await repo.countUnreadThreads("org1", "u1")).toBe(3);
    const { text, values } = sqlOf(prisma.$queryRaw.mock.calls[0] as unknown[]);
    expect(text).toContain("COUNT(DISTINCT m.thread_id)");
    expect(values).toEqual(["u1", "org1", "u1"]);
  });

  it("marks read at max(now, newest message) through an org-filtered thread", async () => {
    const now = at("2026-11-29T10:00:00.000Z");
    const future = at("2026-11-29T10:00:05.000Z");
    message.findFirst.mockResolvedValue({ created_at: future });
    participantUpdateMany.mockResolvedValue({ count: 1 });

    expect(await repo.markRead("org1", "t1", "u1", now)).toEqual(future);
    expect(participantUpdateMany).toHaveBeenCalledWith({
      where: { thread_id: "t1", user_id: "u1", thread: { organization_id: "org1" } },
      data: { lastReadAt: future },
    });

    message.findFirst.mockResolvedValue(null);
    participantUpdateMany.mockResolvedValue({ count: 0 });
    expect(await repo.markRead("org1", "t1", "u9", now)).toBeNull();
  });

  describe("startThread", () => {
    const input = {
      propertyId: "p1",
      subject: "Apt",
      senderId: "u1",
      recipientId: "u2",
      body: "Hi",
    };
    const created = { id: "m1", created_at: at("2026-11-29T10:00:00.000Z") };

    beforeEach(() => {
      tx.$queryRaw.mockResolvedValue([{ id: "p1" }]);
      tx.message.create.mockResolvedValue(created);
    });

    it("returns null when the property is not in the org", async () => {
      tx.$queryRaw.mockResolvedValue([]);
      expect(await repo.startThread("org1", input)).toBeNull();
      expect(tx.messageThread.findFirst).not.toHaveBeenCalled();
    });

    it("reuses the thread whose participants are exactly the pair", async () => {
      tx.messageThread.findFirst.mockResolvedValue({ id: "t1" });
      const result = await repo.startThread("org1", input);

      expect(tx.messageThread.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            organization_id: "org1",
            property_id: "p1",
            participants: { every: { user_id: { in: ["u1", "u2"] } } },
            AND: [
              { participants: { some: { user_id: "u1" } } },
              { participants: { some: { user_id: "u2" } } },
            ],
          },
        }),
      );
      expect(tx.messageThread.create).not.toHaveBeenCalled();
      expect(result).toEqual({ threadId: "t1", message: created });
    });

    it("creates the thread with both participants, then appends and bumps the times", async () => {
      tx.messageThread.findFirst.mockResolvedValue(null);
      tx.messageThread.create.mockResolvedValue({ id: "t-new" });

      const result = await repo.startThread("org1", input);

      expect(tx.messageThread.create).toHaveBeenCalledWith({
        data: {
          organization_id: "org1",
          property_id: "p1",
          subject: "Apt",
          participants: { create: [{ user_id: "u1" }, { user_id: "u2" }] },
        },
        select: { id: true },
      });
      expect(tx.message.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { organization_id: "org1", thread_id: "t-new", from_user_id: "u1", body: "Hi" },
        }),
      );
      expect(tx.messageThread.updateMany).toHaveBeenCalledWith({
        where: {
          id: "t-new",
          organization_id: "org1",
          lastMessageAt: { lt: created.created_at },
        },
        data: { lastMessageAt: created.created_at },
      });
      expect(tx.messageThreadParticipant.updateMany).toHaveBeenCalledWith({
        where: {
          thread_id: "t-new",
          user_id: "u1",
          OR: [{ lastReadAt: null }, { lastReadAt: { lt: created.created_at } }],
        },
        data: { lastReadAt: created.created_at },
      });
      expect(result?.threadId).toBe("t-new");
    });
  });

  it("sendMessage appends in a transaction and bumps lastMessageAt + sender lastReadAt", async () => {
    const created = { id: "m2", created_at: at("2026-11-29T12:00:00.000Z") };
    tx.message.create.mockResolvedValue(created);
    expect(await repo.sendMessage("org1", "t1", "u2", "Yo")).toBe(created);
    // Both bumps only move forward (a concurrent, newer send may have committed first).
    expect(tx.messageThread.updateMany).toHaveBeenCalledWith({
      where: { id: "t1", organization_id: "org1", lastMessageAt: { lt: created.created_at } },
      data: { lastMessageAt: created.created_at },
    });
    expect(tx.messageThreadParticipant.updateMany).toHaveBeenCalledWith({
      where: {
        thread_id: "t1",
        user_id: "u2",
        OR: [{ lastReadAt: null }, { lastReadAt: { lt: created.created_at } }],
      },
      data: { lastReadAt: created.created_at },
    });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { stubLocalStorage } from "@/test/memory-storage";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { messagesService, resetMockMessages } = await import("@/services/messages.service");

const NOW = new Date(2026, 10, 29, 12);

function actAs(role: string): void {
  stubLocalStorage({ "demo-role": role });
}

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe("messagesService (mock mode)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    resetMockMessages();
    actAs("OWNER");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("lists the demo owner's threads newest first with unread counts", async () => {
    const page = await messagesService.listThreads();
    expect(page.data.map((t) => t.id)).toEqual(["thread-c1", "thread-c2", "thread-c3"]);
    expect(page.data.map((t) => t.unread_count)).toEqual([2, 0, 0]);
    expect(page.meta).toEqual({ total: 3, page: 1, limit: 20, unread: 1 });

    const [c1] = page.data;
    expect(c1.participants.map((p) => p.id).sort()).toEqual(["user-agent", "user-owner"]);
    expect(c1.property).toEqual({ id: "prop-2", name: "Apartament Centrul Vechi" });
    expect(c1.last_message).toMatchObject({ id: "msg-c1-8", body_key: "messages.mock.c1m8" });

    // meta.unread ignores paging and filters.
    const preview = await messagesService.listThreads({ page: 1, limit: 1 });
    expect(preview.data).toHaveLength(1);
    expect(preview.meta.unread).toBe(1);
    const filtered = await messagesService.listThreads({ propertyId: "prop-1" });
    expect(filtered.data.map((t) => t.id)).toEqual(["thread-c2"]);
    expect(filtered.meta.unread).toBe(1);
  });

  it("pages a thread's messages newest first", async () => {
    const first = await messagesService.listMessages("thread-c1", { limit: 5 });
    expect(first.meta).toEqual({ total: 8, page: 1, limit: 5 });
    expect(first.data.map((m) => m.id)).toEqual([
      "msg-c1-8",
      "msg-c1-7",
      "msg-c1-6",
      "msg-c1-5",
      "msg-c1-4",
    ]);
    const second = await messagesService.listMessages("thread-c1", { page: 2, limit: 5 });
    expect(second.data.map((m) => m.id)).toEqual(["msg-c1-3", "msg-c1-2", "msg-c1-1"]);
  });

  it("markRead zeroes the caller's unread count and meta.unread", async () => {
    const result = await messagesService.markRead("thread-c1");
    expect(result).toEqual({ threadId: "thread-c1", lastReadAt: NOW.toISOString() });

    const page = await messagesService.listThreads();
    expect(page.data[0].unread_count).toBe(0);
    expect(page.meta.unread).toBe(0);
  });

  it("send appends, bumps last_message_at and never counts as unread for the sender", async () => {
    vi.setSystemTime(new Date(NOW.getTime() + 60_000));
    const sent = await messagesService.send("thread-c3", "  Any news?  ");
    expect(sent).toMatchObject({
      thread_id: "thread-c3",
      body: "Any news?",
      from_user: { id: "user-owner" },
    });

    const page = await messagesService.listThreads();
    expect(page.data[0]).toMatchObject({
      id: "thread-c3",
      unread_count: 0,
      last_message_at: sent.created_at,
    });
    expect(page.data[0].last_message?.id).toBe(sent.id);

    // The other participant sees it unread.
    actAs("ORG_ADMIN");
    const admin = await messagesService.listThreads();
    expect(admin.data.find((t) => t.id === "thread-c3")?.unread_count).toBe(1);
    expect(admin.meta.unread).toBe(1);

    actAs("OWNER");
    expect((await rejection(messagesService.send("thread-c3", "   "))).status).toBe(400);
  });

  it("startThread finds the existing thread for the same pair and property", async () => {
    // An owner without recipientId writes to the agent of the property's most recently updated listing.
    const thread = await messagesService.startThread({ propertyId: "prop-2", body: "Hello again" });
    expect(thread.id).toBe("thread-c1");
    expect(thread.last_message?.body).toBe("Hello again");
    expect((await messagesService.listMessages("thread-c1")).meta.total).toBe(9);
  });

  it("startThread creates a new thread for another pair, with the property name as subject", async () => {
    const thread = await messagesService.startThread({ propertyId: "prop-1", body: "Question" });
    expect(thread.id).not.toMatch(/^thread-c/);
    expect(thread).toMatchObject({ subject: "Vila Oana - Poiana Brașov", unread_count: 0 });
    expect(thread.participants.map((p) => p.id).sort()).toEqual(["user-agent", "user-owner"]);

    actAs("AGENT");
    const agent = await messagesService.listThreads();
    expect(agent.data[0]).toMatchObject({ id: thread.id, unread_count: 1 });

    // The agent's reply without recipientId resolves to the owner → the same thread.
    const reply = await messagesService.startThread({ propertyId: "prop-1", body: "Answer" });
    expect(reply.id).toBe(thread.id);
    expect(reply.unread_count).toBe(0);
  });

  it("an agent's contact-owner message shows up unread in the owner's inbox (contact dialog path)", async () => {
    // prop-3: no demo thread yet; the agent's dialog sends without recipientId → the owner.
    actAs("AGENT");
    const sent = await messagesService.startThread({ propertyId: "prop-3", body: "Photos are up" });
    expect(sent.unread_count).toBe(0);

    actAs("OWNER");
    const inbox = await messagesService.listThreads();
    expect(inbox.data[0]).toMatchObject({
      id: sent.id,
      property: { id: "prop-3" },
      unread_count: 1,
      last_message: { body: "Photos are up" },
    });
    // c1 (2 unread) + the new thread.
    expect(inbox.meta.unread).toBe(2);
  });

  it("validates the recipient like the API", async () => {
    // Explicit recipient unrelated to the property → 400.
    expect(
      (
        await rejection(
          messagesService.startThread({
            propertyId: "prop-1",
            recipientId: "user-agent-2",
            body: "x",
          }),
        )
      ).status,
    ).toBe(400);
    // Self → 400; an org admin of the caller's org is fine.
    expect(
      (
        await rejection(
          messagesService.startThread({
            propertyId: "prop-1",
            recipientId: "user-owner",
            body: "x",
          }),
        )
      ).status,
    ).toBe(400);
    await expect(
      messagesService.startThread({ propertyId: "prop-4", recipientId: "user-super", body: "x" }),
    ).resolves.toMatchObject({ id: "thread-c3" });
    // Unknown property → 404.
    expect(
      (await rejection(messagesService.startThread({ propertyId: "nope", body: "x" }))).status,
    ).toBe(404);
  });

  it("answers 422 NO_RECIPIENT when nobody can be resolved", async () => {
    const { listings } = await import("@/data/mockData");
    const prop3 = listings.filter((l) => l.property_id === "prop-3");
    const saved = prop3.map((l) => l.assigned_agent_id);
    prop3.forEach((l) => (l.assigned_agent_id = "user-dev")); // INACTIVE user
    try {
      const error = await rejection(
        messagesService.startThread({ propertyId: "prop-3", body: "x" }),
      );
      expect(error).toMatchObject({ status: 422, code: "NO_RECIPIENT" });
    } finally {
      prop3.forEach((l, i) => (l.assigned_agent_id = saved[i]));
    }
  });

  it("hides threads from non-participants", async () => {
    actAs("PUBLISHING_MANAGER");
    expect((await messagesService.listThreads()).data).toEqual([]);
    expect((await rejection(messagesService.getThread("thread-c1"))).status).toBe(404);
    expect((await rejection(messagesService.listMessages("thread-c1"))).status).toBe(404);
    expect((await rejection(messagesService.markRead("thread-c1"))).status).toBe(404);
  });
});

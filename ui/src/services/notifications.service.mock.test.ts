import { beforeEach, describe, expect, it, vi } from "vitest";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { notificationsService, resetMockNotifications } =
  await import("@/services/notifications.service");

describe("notificationsService (mock mode)", () => {
  beforeEach(() => resetMockNotifications());

  it("pages the shared feed 10 at a time, newest first, with the unread count", async () => {
    const first = await notificationsService.list();
    expect(first.data).toHaveLength(10);
    expect(first.meta).toEqual({ total: 20, page: 1, limit: 10, unread: 6 });
    const times = first.data.map((n) => Date.parse(n.created_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);

    const second = await notificationsService.list({ page: 2 });
    expect(second.data.map((n) => n.id)[0]).toBe("notif-m1");
    expect(await notificationsService.list({ page: 3 })).toMatchObject({ data: [] });
  });

  it("returns the 5 newest for the bell", async () => {
    const preview = await notificationsService.list({ limit: 5 });
    expect(preview.data.map((n) => n.id)).toEqual([
      "notif-n1",
      "notif-n2",
      "notif-n3",
      "notif-n4",
      "notif-n5",
    ]);
  });

  it("filters by read state and category", async () => {
    expect((await notificationsService.list({ unread: true })).meta.total).toBe(6);
    expect((await notificationsService.list({ read: true })).meta.total).toBe(14);
    const bookings = await notificationsService.list({ category: "booking" });
    expect(bookings.data.map((n) => n.id)).toEqual(["notif-n5", "notif-m1", "notif-m7"]);
    expect(bookings.meta.unread).toBe(6);
  });

  it("markRead, remove and markAllRead persist", async () => {
    const row = await notificationsService.markRead("notif-n1");
    expect(row.readAt).not.toBeNull();
    await notificationsService.remove("notif-n2");

    let page = await notificationsService.list();
    expect(page.meta).toMatchObject({ total: 19, unread: 4 });
    expect(page.data.some((n) => n.id === "notif-n2")).toBe(false);

    await notificationsService.markAllRead();
    page = await notificationsService.list();
    expect(page.meta.unread).toBe(0);
  });

  it("removeRead deletes only read rows", async () => {
    await notificationsService.removeRead();
    const page = await notificationsService.list();
    expect(page.meta).toMatchObject({ total: 6, unread: 6 });
    expect(page.data.every((n) => n.readAt === null)).toBe(true);
  });

  it("markRead rejects an unknown id", async () => {
    await expect(notificationsService.markRead("nope")).rejects.toThrow();
  });
});

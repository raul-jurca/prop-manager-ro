import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { orgKeys } from "@/hooks/queries/use-organizations";
import { handleRealtimeEvent, type RealtimeEventContext } from "@/lib/realtime/realtime-events";

describe("handleRealtimeEvent", () => {
  let queryClient: QueryClient;
  let invalidate: MockInstance<QueryClient["invalidateQueries"]>;
  let ctx: RealtimeEventContext & {
    onSessionTerminated: ReturnType<typeof vi.fn>;
    onNotification: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    queryClient = new QueryClient();
    invalidate = vi.spyOn(queryClient, "invalidateQueries");
    ctx = {
      queryClient,
      getOwnSessionId: () => "own-sid",
      onSessionTerminated: vi.fn(),
      onNotification: vi.fn(),
    };
  });

  function invalidatedPrefixes(): unknown[] {
    return invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey);
  }

  const notification = {
    id: "n1",
    organization_id: "org-1",
    user_id: "u1",
    type: "LISTING_RETURNED",
    title: "Listing returned",
    body: "Fix the photos",
    payload: { listingId: "l1", status: "RETURNED_TO_AGENT" },
    readAt: null,
    created_at: "2026-11-29T10:00:00.000Z",
    updated_at: "2026-11-29T10:00:00.000Z",
  };

  it("notification:new invalidates notifications and hands the row to onNotification", () => {
    handleRealtimeEvent("notification:new", notification, ctx);

    expect(invalidatedPrefixes()).toEqual([["notifications"]]);
    expect(ctx.onNotification).toHaveBeenCalledExactlyOnceWith(notification);
  });

  it("listing:status-changed invalidates listings and approvals", () => {
    handleRealtimeEvent(
      "listing:status-changed",
      { listingId: "l1", from: "PENDING_APPROVAL", to: "APPROVED" },
      ctx,
    );

    expect(invalidatedPrefixes()).toEqual([["listings"], ["approvals"]]);
  });

  it.each([
    ["APPROVED", "LIVE"],
    ["LIVE", "SUSPENDED"],
  ])("listing:status-changed %s → %s also invalidates ota", (from, to) => {
    handleRealtimeEvent("listing:status-changed", { listingId: "l1", from, to }, ctx);

    expect(invalidatedPrefixes()).toEqual([["listings"], ["approvals"], ["ota"]]);
  });

  it("session:updated invalidates sessions", () => {
    handleRealtimeEvent(
      "session:updated",
      { sessionId: "s1", userId: "u1", organizationId: null, isActive: true },
      ctx,
    );

    expect(invalidatedPrefixes()).toEqual([["sessions"]]);
  });

  it("booking:changed invalidates bookings and reports", () => {
    handleRealtimeEvent(
      "booking:changed",
      { bookingId: "b1", propertyId: "p1", action: "cancelled" },
      ctx,
    );

    expect(invalidatedPrefixes()).toEqual([["bookings"], ["reports"]]);
  });

  it("message:new invalidates the thread lists, the badge, the thread and its messages", () => {
    handleRealtimeEvent("message:new", { threadId: "t1", message: { id: "m1" } }, ctx);

    expect(invalidatedPrefixes()).toEqual([
      ["messages", "threads"],
      ["messages", "preview"],
      ["messages", "thread", "t1"],
      ["messages", "messages", "t1"],
    ]);
  });

  it("message:read invalidates the thread lists, the badge and the thread, not its messages", () => {
    handleRealtimeEvent(
      "message:read",
      { threadId: "t1", userId: "u1", lastReadAt: "2026-11-29T10:00:00.000Z" },
      ctx,
    );

    expect(invalidatedPrefixes()).toEqual([
      ["messages", "threads"],
      ["messages", "preview"],
      ["messages", "thread", "t1"],
    ]);
  });

  it("ota:sync-state invalidates ota", () => {
    handleRealtimeEvent("ota:sync-state", { id: "c1", state: "SYNCED" }, ctx);

    expect(invalidatedPrefixes()).toEqual([["ota"]]);
  });

  it("org:user-count-changed patches the cached limits and invalidates organizations + users", () => {
    queryClient.setQueryData(orgKeys.limits("org-1"), {
      id: "org-1",
      name: "Vila Oana",
      maxUsers: 300,
      currentUserCount: 287,
    });

    handleRealtimeEvent(
      "org:user-count-changed",
      { organizationId: "org-1", currentUserCount: 288, maxUsers: 300 },
      ctx,
    );

    expect(queryClient.getQueryData(orgKeys.limits("org-1"))).toEqual({
      id: "org-1",
      name: "Vila Oana",
      maxUsers: 300,
      currentUserCount: 288,
    });
    expect(invalidatedPrefixes()).toEqual([["organizations"], ["users"]]);
  });

  it("org:user-count-changed does not create a limits entry that was never loaded", () => {
    handleRealtimeEvent(
      "org:user-count-changed",
      { organizationId: "org-2", currentUserCount: 1, maxUsers: 5 },
      ctx,
    );

    expect(queryClient.getQueryData(orgKeys.limits("org-2"))).toBeUndefined();
  });

  it("session:terminated for the own session calls onSessionTerminated once", () => {
    handleRealtimeEvent("session:terminated", { sessionId: "own-sid", reason: "OVERRIDDEN" }, ctx);

    expect(ctx.onSessionTerminated).toHaveBeenCalledTimes(1);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it.each([
    ["another session", { sessionId: "other-sid", reason: "OVERRIDDEN" }],
    ["the own session on LOGOUT", { sessionId: "own-sid", reason: "LOGOUT" }],
    ["a malformed payload", { sessionId: 42 }],
  ])("session:terminated for %s does nothing", (_label, payload) => {
    handleRealtimeEvent("session:terminated", payload, ctx);

    expect(ctx.onSessionTerminated).not.toHaveBeenCalled();
  });

  it("session:terminated does nothing without a stored token", () => {
    ctx.getOwnSessionId = () => null;

    handleRealtimeEvent("session:terminated", { sessionId: "own-sid", reason: "ADMIN" }, ctx);

    expect(ctx.onSessionTerminated).not.toHaveBeenCalled();
  });

  it.each([
    ["notification:new", { id: "n1" }],
    ["listing:status-changed", { listingId: "l1" }],
    ["org:user-count-changed", { organizationId: "org-1", currentUserCount: "1", maxUsers: 5 }],
    ["session:updated", null],
    ["ota:sync-state", "x"],
    ["booking:changed", { propertyId: "p1" }],
    ["booking:changed", null],
    ["message:new", { message: { id: "m1" } }],
    ["message:read", { threadId: 1 }],
    ["unknown:event", { any: true }],
  ])("ignores %s with a malformed payload", (event, payload) => {
    expect(() => handleRealtimeEvent(event, payload, ctx)).not.toThrow();

    expect(invalidate).not.toHaveBeenCalled();
    expect(ctx.onNotification).not.toHaveBeenCalled();
    expect(ctx.onSessionTerminated).not.toHaveBeenCalled();
  });
});

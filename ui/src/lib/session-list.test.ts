import { describe, expect, it } from "vitest";
import { groupSessionsByUser, newSuspiciousSessions, suspiciousIds } from "@/lib/session-list";
import type { UserSession } from "@/types/session.types";

function session(sessionId: string, userId: string, isSuspicious = false): UserSession {
  return {
    sessionId,
    userId,
    userEmail: `${userId}@demo.ro`,
    userName: userId,
    userRole: "OWNER",
    organizationId: null,
    organizationName: null,
    deviceType: "desktop",
    browser: "Chrome",
    os: "macOS",
    ipAddress: "1.1.1.1",
    location: "Cluj, RO",
    loginAt: "2026-11-29T10:00:00.000Z",
    lastActivityAt: "2026-11-29T10:00:00.000Z",
    isCurrentSession: false,
    isSuspicious,
  };
}

describe("groupSessionsByUser", () => {
  it("groups per user in first-seen order with counts", () => {
    const groups = groupSessionsByUser([
      session("a", "u1"),
      session("b", "u2"),
      session("c", "u1"),
    ]);
    expect(groups.map((g) => [g.userId, g.sessionCount])).toEqual([
      ["u1", 2],
      ["u2", 1],
    ]);
    expect(groups[0].sessions.map((s) => s.sessionId)).toEqual(["a", "c"]);
  });

  it("flags only concurrent groups with a suspicious session", () => {
    const groups = groupSessionsByUser([
      session("a", "u1", true),
      session("b", "u1"),
      session("c", "u2", true),
      session("d", "u3"),
      session("e", "u3"),
    ]);
    expect(groups.map((g) => g.isFlagged)).toEqual([true, false, false]);
  });

  it("returns no groups for no sessions", () => {
    expect(groupSessionsByUser([])).toEqual([]);
  });
});

describe("newSuspiciousSessions", () => {
  it("includes a known session that has just been flagged", () => {
    const before = [session("a", "u1")];
    const after = [session("a", "u1", true)];
    expect(newSuspiciousSessions(suspiciousIds(before), after).map((s) => s.sessionId)).toEqual([
      "a",
    ]);
  });

  it("returns suspicious sessions that were not seen before", () => {
    const list = [session("a", "u1", true), session("b", "u1", true), session("c", "u2")];
    expect(newSuspiciousSessions(new Set(["a"]), list).map((s) => s.sessionId)).toEqual(["b"]);
  });

  it("ignores new sessions that are not suspicious", () => {
    expect(newSuspiciousSessions(new Set(), [session("c", "u2")])).toEqual([]);
  });
});

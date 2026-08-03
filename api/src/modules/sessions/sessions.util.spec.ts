import { ForbiddenException } from "@nestjs/common";
import { Role } from "@prisma/client";
import { ActiveSessionRow } from "./sessions.repository";
import { UserSessionDto } from "./sessions.types";
import {
  assertCanTerminateSession,
  groupConcurrentSessions,
  toUserSessionDto,
} from "./sessions.util";

function row(overrides: Partial<ActiveSessionRow> = {}): ActiveSessionRow {
  return {
    id: "sess_1",
    user_id: "u1",
    organization_id: "org1",
    deviceType: "desktop",
    browser: "Chrome",
    os: "Windows",
    ipAddress: "1.2.3.4",
    location: "Bucharest, RO",
    isSuspicious: false,
    suspiciousReason: null,
    isActive: true,
    loginAt: new Date("2026-07-01T00:00:00.000Z"),
    lastActivityAt: new Date("2026-07-09T00:00:00.000Z"),
    terminatedAt: null,
    user: { email: "a@b.ro", firstName: "Ion", lastName: "Popescu", role: "AGENT" as Role },
    ...overrides,
  };
}

describe("toUserSessionDto", () => {
  it("maps a Prisma row + org name map to the frontend UserSession shape", () => {
    const orgNames = new Map([["org1", "Vila Oana SRL"]]);
    const dto = toUserSessionDto(row(), orgNames, "sess_1");

    expect(dto).toEqual<UserSessionDto>({
      sessionId: "sess_1",
      userId: "u1",
      userEmail: "a@b.ro",
      userName: "Ion Popescu",
      userRole: "AGENT",
      organizationId: "org1",
      organizationName: "Vila Oana SRL",
      deviceType: "desktop",
      browser: "Chrome",
      os: "Windows",
      ipAddress: "1.2.3.4",
      location: "Bucharest, RO",
      loginAt: "2026-07-01T00:00:00.000Z",
      lastActivityAt: "2026-07-09T00:00:00.000Z",
      isCurrentSession: true,
      isSuspicious: false,
      suspiciousReason: undefined,
    });
  });

  it("marks isCurrentSession false when the id doesn't match the caller's sid", () => {
    expect(toUserSessionDto(row(), new Map(), "sess_2").isCurrentSession).toBe(false);
  });

  it("falls back to null organizationName when the org id has no match", () => {
    const dto = toUserSessionDto(row({ organization_id: "org-unknown" }), new Map(), null);
    expect(dto.organizationName).toBeNull();
  });

  it("returns null organizationId/organizationName for a null organization_id", () => {
    const dto = toUserSessionDto(row({ organization_id: null }), new Map(), null);
    expect(dto.organizationId).toBeNull();
    expect(dto.organizationName).toBeNull();
  });
});

describe("groupConcurrentSessions", () => {
  const base: UserSessionDto = {
    sessionId: "s1",
    userId: "u1",
    userEmail: "a@b.ro",
    userName: "Ion Popescu",
    userRole: "AGENT",
    organizationId: "org1",
    organizationName: "Vila Oana SRL",
    deviceType: "desktop",
    browser: "Chrome",
    os: "Windows",
    ipAddress: "1.2.3.4",
    location: "Bucharest, RO",
    loginAt: "2026-07-01T00:00:00.000Z",
    lastActivityAt: "2026-07-09T00:00:00.000Z",
    isCurrentSession: false,
    isSuspicious: false,
  };

  it("excludes a user with a single active session", () => {
    expect(groupConcurrentSessions([base])).toEqual([]);
  });

  it("groups a user with 2+ active sessions and flags the group when any session is suspicious", () => {
    const second: UserSessionDto = {
      ...base,
      sessionId: "s2",
      isSuspicious: true,
      suspiciousReason: "New device",
    };

    const groups = groupConcurrentSessions([base, second]);

    expect(groups).toEqual([
      {
        userId: "u1",
        userEmail: "a@b.ro",
        userName: "Ion Popescu",
        userRole: "AGENT",
        organizationName: "Vila Oana SRL",
        sessionCount: 2,
        sessions: [base, second],
        isFlagged: true,
      },
    ]);
  });

  it("does not flag a group when no session in it is suspicious", () => {
    const groups = groupConcurrentSessions([base, { ...base, sessionId: "s2" }]);
    expect(groups[0].isFlagged).toBe(false);
  });

  it("keeps different users in separate groups", () => {
    const groups = groupConcurrentSessions([
      base,
      { ...base, sessionId: "s2" },
      { ...base, sessionId: "s3", userId: "u2", userEmail: "c@d.ro" },
      { ...base, sessionId: "s4", userId: "u2", userEmail: "c@d.ro" },
    ]);
    expect(groups.map((g) => g.userId).sort()).toEqual(["u1", "u2"]);
  });
});

describe("assertCanTerminateSession", () => {
  it("allows a SYSTEM_ADMINISTRATOR to terminate any session", () => {
    expect(() =>
      assertCanTerminateSession(
        { sub: "admin1", role: "SYSTEM_ADMINISTRATOR" },
        { user_id: "someone-else" },
      ),
    ).not.toThrow();
  });

  it("allows a user to terminate their own session", () => {
    expect(() =>
      assertCanTerminateSession({ sub: "u1", role: "AGENT" }, { user_id: "u1" }),
    ).not.toThrow();
  });

  it("rejects a non-admin terminating someone else's session with ForbiddenException", () => {
    expect(() =>
      assertCanTerminateSession({ sub: "u1", role: "AGENT" }, { user_id: "u2" }),
    ).toThrow(ForbiddenException);
  });
});

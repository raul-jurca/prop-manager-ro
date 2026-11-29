import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { NotificationsService } from "../notifications/notifications.service";
import { RealtimeService } from "../realtime/realtime.service";
import { SessionService } from "../auth/session.service";
import { PrismaService } from "../../prisma/prisma.service";
import { SessionsRepository } from "./sessions.repository";
import { SessionsService } from "./sessions.service";

function build() {
  const prisma = {
    $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb({})),
    user: { findUnique: jest.fn() },
  } as unknown as PrismaService;
  const repo = {
    findAllActive: jest.fn(),
    findOrganizationNames: jest.fn().mockResolvedValue(new Map()),
    findById: jest.fn(),
  } as unknown as SessionsRepository;
  const authSessions = {
    deactivateOne: jest.fn().mockResolvedValue({ count: 1 }),
    deactivateAllForUser: jest.fn().mockResolvedValue([]),
  } as unknown as SessionService;
  const realtime = { emitSessionEnded: jest.fn() } as unknown as RealtimeService;
  const notifications = { create: jest.fn() } as unknown as NotificationsService;
  const service = new SessionsService(prisma, repo, authSessions, realtime, notifications);
  return { service, prisma, repo, authSessions, realtime, notifications };
}

const AGENT_CALLER = {
  sub: "u1",
  email: "a@b.ro",
  role: "AGENT" as const,
  organization_id: "org1",
  sid: "s1",
  type: "access" as const,
  iat: 0,
  exp: 0,
};

const ADMIN_CALLER = {
  sub: "admin1",
  email: "admin@b.ro",
  role: "SYSTEM_ADMINISTRATOR" as const,
  organization_id: null,
  sid: "admin-sid",
  type: "access" as const,
  iat: 0,
  exp: 0,
};

describe("SessionsService.list", () => {
  it("fetches active sessions, resolves org names, and maps to the frontend shape", async () => {
    const { service, repo } = build();
    (repo.findAllActive as jest.Mock).mockResolvedValue([
      {
        id: "s1",
        user_id: "u1",
        organization_id: "org1",
        deviceType: "desktop",
        browser: "Chrome",
        os: "Windows",
        ipAddress: "1.1.1.1",
        location: "Bucharest, RO",
        isSuspicious: false,
        suspiciousReason: null,
        isActive: true,
        loginAt: new Date("2026-07-01T00:00:00.000Z"),
        lastActivityAt: new Date("2026-07-09T00:00:00.000Z"),
        terminatedAt: null,
        user: { email: "a@b.ro", firstName: "Ion", lastName: "Popescu", role: "AGENT" },
      },
    ]);
    (repo.findOrganizationNames as jest.Mock).mockResolvedValue(
      new Map([["org1", "Vila Oana SRL"]]),
    );

    const result = await service.list("s1");

    expect(repo.findOrganizationNames).toHaveBeenCalledWith(["org1"]);
    expect(result).toEqual([
      expect.objectContaining({
        sessionId: "s1",
        organizationName: "Vila Oana SRL",
        isCurrentSession: true,
      }),
    ]);
  });
});

describe("SessionsService.terminate", () => {
  it("terminates the caller's own session without requiring sysadmin", async () => {
    const { service, repo, authSessions, realtime } = build();
    (repo.findById as jest.Mock).mockResolvedValue({
      id: "s1",
      user_id: "u1",
      organization_id: "org1",
      isActive: true,
    });

    await service.terminate("s1", AGENT_CALLER);

    expect(authSessions.deactivateOne).toHaveBeenCalledWith(expect.anything(), "s1");
    expect(realtime.emitSessionEnded).toHaveBeenCalledWith(
      { sessionId: "s1", userId: "u1", organizationId: "org1" },
      "ADMIN",
    );
  });

  it("announces nothing when the session was ended concurrently (0 rows updated)", async () => {
    const { service, repo, authSessions, realtime } = build();
    (repo.findById as jest.Mock).mockResolvedValue({
      id: "s1",
      user_id: "u1",
      organization_id: "org1",
      isActive: true,
    });
    (authSessions.deactivateOne as jest.Mock).mockResolvedValue({ count: 0 });

    await service.terminate("s1", AGENT_CALLER);

    expect(realtime.emitSessionEnded).not.toHaveBeenCalled();
  });

  it("lets a SYSTEM_ADMINISTRATOR terminate anyone's session", async () => {
    const { service, repo, authSessions } = build();
    (repo.findById as jest.Mock).mockResolvedValue({
      id: "s2",
      user_id: "someone-else",
      isActive: true,
    });

    await service.terminate("s2", ADMIN_CALLER);

    expect(authSessions.deactivateOne).toHaveBeenCalledWith(expect.anything(), "s2");
  });

  it("rejects a non-admin terminating someone else's session with 403", async () => {
    const { service, repo, authSessions, realtime } = build();
    (repo.findById as jest.Mock).mockResolvedValue({
      id: "s3",
      user_id: "someone-else",
      isActive: true,
    });

    await expect(service.terminate("s3", AGENT_CALLER)).rejects.toBeInstanceOf(ForbiddenException);
    expect(authSessions.deactivateOne).not.toHaveBeenCalled();
    expect(realtime.emitSessionEnded).not.toHaveBeenCalled();
  });

  it("throws 404 when the session doesn't exist or is already inactive", async () => {
    const { service, repo } = build();
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(service.terminate("missing", AGENT_CALLER)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe("SessionsService.terminateAllForUser", () => {
  it("deactivates every active session and emits one event per session", async () => {
    const { service, prisma, authSessions, realtime } = build();
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: "u1", organization_id: "org1" });
    const ended = [
      { sessionId: "s1", userId: "u1", organizationId: "org1" },
      { sessionId: "s2", userId: "u1", organizationId: "org1" },
    ];
    (authSessions.deactivateAllForUser as jest.Mock).mockResolvedValue(ended);

    await service.terminateAllForUser("u1");

    expect(authSessions.deactivateAllForUser).toHaveBeenCalledWith(expect.anything(), "u1");
    expect(realtime.emitSessionEnded).toHaveBeenCalledTimes(2);
    expect(realtime.emitSessionEnded).toHaveBeenCalledWith(ended[0], "ADMIN");
    expect(realtime.emitSessionEnded).toHaveBeenCalledWith(ended[1], "ADMIN");
  });

  it("emits nothing when the deactivation transaction throws", async () => {
    const { service, prisma, realtime } = build();
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: "u1", organization_id: "org1" });
    (prisma.$transaction as jest.Mock).mockRejectedValueOnce(new Error("db down"));

    await expect(service.terminateAllForUser("u1")).rejects.toThrow("db down");
    expect(realtime.emitSessionEnded).not.toHaveBeenCalled();
  });

  it("emits nothing when the user has no active sessions", async () => {
    const { service, prisma, realtime } = build();
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: "u1" });

    await service.terminateAllForUser("u1");

    expect(realtime.emitSessionEnded).not.toHaveBeenCalled();
  });

  it("throws 404 for an unknown user", async () => {
    const { service, prisma } = build();
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.terminateAllForUser("missing")).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("SessionsService.notifyUser", () => {
  it("creates a GENERIC notification and never touches sessions", async () => {
    const { service, prisma, notifications, authSessions } = build();
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: "u1", organization_id: "org1" });

    await service.notifyUser("u1");

    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u1",
        organizationId: "org1",
        type: "GENERIC",
        payload: { kind: "security" },
      }),
    );
    expect(authSessions.deactivateOne).not.toHaveBeenCalled();
    expect(authSessions.deactivateAllForUser).not.toHaveBeenCalled();
  });

  it("throws 404 for an unknown user", async () => {
    const { service, prisma } = build();
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.notifyUser("missing")).rejects.toBeInstanceOf(NotFoundException);
  });
});

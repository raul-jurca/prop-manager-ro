import { BadRequestException, UnauthorizedException } from "@nestjs/common";
import { AuthService } from "./auth.service";

function makeConfig(): { getOrThrow: (k: string) => string } {
  return {
    getOrThrow: (k: string) => (k === "FRONTEND_URL" ? "http://localhost:8080" : "development"),
  };
}

describe("AuthService password reset", () => {
  const prisma = {
    user: { findUnique: jest.fn() },
    passwordResetToken: { findUnique: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
  };
  const crypto = {
    hashToken: jest.fn(() => Promise.resolve("hashed-token")),
    compareToken: jest.fn(),
    hashPassword: jest.fn(() => Promise.resolve("hashed-password")),
  };
  const tokens = {
    signPasswordReset: jest.fn(() =>
      Promise.resolve({
        token: "reset-jwt",
        expiresAt: new Date(Date.now() + 3600_000),
      }),
    ),
    verifyPasswordReset: jest.fn(),
  };
  const endedRefs = [
    { sessionId: "s1", userId: "u1", organizationId: "org1" },
    { sessionId: "s2", userId: "u1", organizationId: "org1" },
  ];
  const sessions = { deactivateAllForUser: jest.fn(() => Promise.resolve(endedRefs)) };
  const mail = { sendPasswordReset: jest.fn() };
  const passwordPolicy = { assert: jest.fn() };
  const realtime = { emitSessionEnded: jest.fn() };

  const service = new AuthService(
    prisma as never,
    crypto as never,
    tokens as never,
    sessions as never,
    makeConfig() as never,
    mail as never,
    passwordPolicy as never,
    realtime as never,
  );

  beforeEach(() => jest.clearAllMocks());

  describe("requestPasswordReset", () => {
    it("does nothing (still resolves) for an unknown email — never leaks existence", async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(
        service.requestPasswordReset({ email: "nobody@example.com" }),
      ).resolves.toBeUndefined();
      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
      expect(mail.sendPasswordReset).not.toHaveBeenCalled();
    });

    it("creates a hashed reset token and emails the link for a known user", async () => {
      prisma.user.findUnique.mockResolvedValue({ id: "u1", email: "a@b.ro" });
      await service.requestPasswordReset({ email: "a@b.ro" });
      expect(prisma.passwordResetToken.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ user_id: "u1", tokenHash: "hashed-token" }),
        }),
      );
      expect(mail.sendPasswordReset).toHaveBeenCalledWith(
        "a@b.ro",
        expect.objectContaining({ resetUrl: expect.stringContaining("reset-jwt") }),
      );
    });
  });

  describe("confirmPasswordReset", () => {
    it("rejects an expired or already-used token", async () => {
      tokens.verifyPasswordReset.mockResolvedValue({ sub: "u1", jti: "reset-1" });
      prisma.passwordResetToken.findUnique.mockResolvedValue({
        id: "reset-1",
        user_id: "u1",
        tokenHash: "hashed-token",
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 3600_000),
      });
      await expect(
        service.confirmPasswordReset({ token: "reset-jwt", newPassword: "Str0ng!Pass" }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(passwordPolicy.assert).not.toHaveBeenCalled();
    });

    it("rejects a weak password with the specific rule surfaced by PasswordPolicyService", async () => {
      tokens.verifyPasswordReset.mockResolvedValue({ sub: "u1", jti: "reset-1" });
      prisma.passwordResetToken.findUnique.mockResolvedValue({
        id: "reset-1",
        user_id: "u1",
        tokenHash: "hashed-token",
        usedAt: null,
        expiresAt: new Date(Date.now() + 3600_000),
      });
      crypto.compareToken.mockResolvedValue(true);
      passwordPolicy.assert.mockImplementation(() => {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "Password does not meet strength requirements.",
          errors: [{ field: "newPassword", message: "Password must contain at least one digit." }],
        });
      });
      await expect(
        service.confirmPasswordReset({ token: "reset-jwt", newPassword: "NoDigitsHere!" }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("on success: hashes the password, marks the token used, and invalidates all sessions + refresh tokens", async () => {
      tokens.verifyPasswordReset.mockResolvedValue({ sub: "u1", jti: "reset-1" });
      prisma.passwordResetToken.findUnique.mockResolvedValue({
        id: "reset-1",
        user_id: "u1",
        tokenHash: "hashed-token",
        usedAt: null,
        expiresAt: new Date(Date.now() + 3600_000),
      });
      crypto.compareToken.mockResolvedValue(true);
      passwordPolicy.assert.mockImplementation(() => undefined);

      const tx = {
        passwordResetToken: { update: jest.fn() },
        user: { update: jest.fn() },
        refreshToken: { updateMany: jest.fn() },
      };
      prisma.$transaction.mockImplementation(async (fn: (client: typeof tx) => Promise<unknown>) =>
        fn(tx),
      );

      await service.confirmPasswordReset({ token: "reset-jwt", newPassword: "Str0ng!Pass" });

      expect(tx.passwordResetToken.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "reset-1" },
          data: expect.objectContaining({ usedAt: expect.any(Date) }),
        }),
      );
      expect(tx.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "u1" }, data: { passwordHash: "hashed-password" } }),
      );
      expect(sessions.deactivateAllForUser).toHaveBeenCalledWith(tx, "u1");
      expect(tx.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { user_id: "u1", revokedAt: null } }),
      );
      expect(realtime.emitSessionEnded).toHaveBeenCalledTimes(2);
      expect(realtime.emitSessionEnded).toHaveBeenCalledWith(endedRefs[0], "PASSWORD_RESET");
      expect(realtime.emitSessionEnded).toHaveBeenCalledWith(endedRefs[1], "PASSWORD_RESET");
    });

    it("emits nothing when the reset transaction throws", async () => {
      tokens.verifyPasswordReset.mockResolvedValue({ sub: "u1", jti: "reset-1" });
      prisma.passwordResetToken.findUnique.mockResolvedValue({
        id: "reset-1",
        user_id: "u1",
        tokenHash: "hashed-token",
        usedAt: null,
        expiresAt: new Date(Date.now() + 3600_000),
      });
      crypto.compareToken.mockResolvedValue(true);
      passwordPolicy.assert.mockImplementation(() => undefined);
      prisma.$transaction.mockRejectedValue(new Error("db down"));

      await expect(
        service.confirmPasswordReset({ token: "reset-jwt", newPassword: "Str0ng!Pass" }),
      ).rejects.toThrow("db down");
      expect(realtime.emitSessionEnded).not.toHaveBeenCalled();
    });
  });
});

describe("AuthService.refresh revoked tokens", () => {
  const tx = { refreshToken: { updateMany: jest.fn() } };
  const prisma = {
    refreshToken: { findUnique: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const ended = [{ sessionId: "s1", userId: "u1", organizationId: "org1" }];
  const sessions = { deactivateAllForUser: jest.fn(() => Promise.resolve(ended)) };
  const realtime = { emitSessionEnded: jest.fn() };
  const crypto = { compareToken: jest.fn(() => Promise.resolve(true)) };
  const tokens = {
    verifyRefresh: jest.fn(() => Promise.resolve({ sub: "u1", sid: "s1", jti: "r1" })),
  };
  const service = new AuthService(
    prisma as never,
    crypto as never,
    tokens as never,
    sessions as never,
    makeConfig() as never,
    {} as never,
    {} as never,
    realtime as never,
  );
  const req = { cookies: { refresh_token: "raw-refresh" } };
  const revokedRow = {
    id: "r1",
    user_id: "u1",
    tokenHash: "hash",
    revokedAt: new Date(),
    expiresAt: new Date(Date.now() + 3600_000),
  };

  beforeEach(() => jest.clearAllMocks());

  it("answers SESSION_TERMINATED without revoking other sessions when the token was revoked without a successor", async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({ ...revokedRow, replacedById: null });

    await expect(service.refresh(req as never, {} as never)).rejects.toThrow("SESSION_TERMINATED");
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(sessions.deactivateAllForUser).not.toHaveBeenCalled();
    expect(realtime.emitSessionEnded).not.toHaveBeenCalled();
  });

  it("treats reuse of a rotated token as theft, revokes every session and announces it", async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({ ...revokedRow, replacedById: "r2" });

    await expect(service.refresh(req as never, {} as never)).rejects.toThrow(
      "Refresh token reuse detected",
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { user_id: "u1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(sessions.deactivateAllForUser).toHaveBeenCalledWith(tx, "u1");
    expect(realtime.emitSessionEnded).toHaveBeenCalledWith(ended[0], "TOKEN_REUSE");
  });
});

describe("AuthService.me", () => {
  const prisma = { user: { findUnique: jest.fn() } };
  const service = new AuthService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    makeConfig() as never,
    {} as never,
    {} as never,
    {} as never,
  );

  const payload = {
    sub: "u1",
    email: "owner@me.ro",
    role: "OWNER" as const,
    organization_id: "org-1",
    sid: "s1",
    type: "access" as const,
    iat: 0,
    exp: 0,
  };

  const baseUser = {
    id: "u1",
    email: "owner@me.ro",
    passwordHash: "secret-hash",
    firstName: "Ana",
    lastName: "Pop",
    avatarInitials: "AP",
    role: "OWNER",
    status: "ACTIVE",
    organization_id: "org-1",
    phone: null,
    avatarUrl: null,
    mfaMethod: "NONE",
    lastActivityAt: null,
    lastLoginAt: new Date("2026-11-01T10:00:00.000Z"),
    created_at: new Date("2026-01-01T00:00:00.000Z"),
  };

  const organization = {
    id: "org-1",
    name: "Me SRL",
    cui: "RO123",
    city: "Cluj",
    subdomain: "me",
    plan: "Pro",
    status: "ACTIVE",
    billingEmail: "billing@me.ro",
    contactPhone: "+40700000000",
  };

  beforeEach(() => jest.clearAllMocks());

  it("returns the mapped user and organization with exactly the documented keys", async () => {
    prisma.user.findUnique.mockResolvedValue({ ...baseUser, organization });

    const result = await service.me(payload);

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: "u1" },
      include: { organization: true },
    });
    expect(Object.keys(result).sort()).toEqual(["organization", "user"]);
    expect(result.user).not.toHaveProperty("passwordHash");
    expect(result.user).not.toHaveProperty("organization");
    expect(Object.keys(result.user).sort()).toEqual(
      [
        "avatarUrl",
        "avatar_initials",
        "createdAt",
        "email",
        "firstName",
        "id",
        "lastLoginAt",
        "lastName",
        "last_active",
        "mfaMethod",
        "name",
        "organization_id",
        "phone",
        "role",
        "status",
      ].sort(),
    );
    expect(result.user).toMatchObject({
      id: "u1",
      name: "Ana Pop",
      organization_id: "org-1",
      role: "OWNER",
    });
    expect(result.organization).toEqual({
      id: "org-1",
      name: "Me SRL",
      cui: "RO123",
      city: "Cluj",
      subdomain: "me",
      plan: "Pro",
      status: "ACTIVE",
    });
  });

  it("returns organization null and organization_id '' for a SYSTEM_ADMINISTRATOR", async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...baseUser,
      role: "SYSTEM_ADMINISTRATOR",
      organization_id: null,
      organization: null,
    });

    const result = await service.me({
      ...payload,
      role: "SYSTEM_ADMINISTRATOR",
      organization_id: null,
    });

    expect(result.organization).toBeNull();
    expect(result.user.organization_id).toBe("");
    expect(result.user.role).toBe("SYSTEM_ADMINISTRATOR");
  });

  it("returns 423 LOCKED for an INACTIVE user", async () => {
    prisma.user.findUnique.mockResolvedValue({ ...baseUser, status: "INACTIVE", organization });
    await expect(service.me(payload)).rejects.toMatchObject({ status: 423 });
  });

  it("returns 423 LOCKED when the organization is SUSPENDED", async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...baseUser,
      organization: { ...organization, status: "SUSPENDED" },
    });
    await expect(service.me(payload)).rejects.toMatchObject({ status: 423 });
  });

  it("throws UnauthorizedException for an unknown sub", async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.me(payload)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe("AuthService session realtime events", () => {
  const tx = {
    refreshToken: { create: jest.fn(), updateMany: jest.fn() },
    user: { update: jest.fn() },
  };
  const prisma = {
    user: { findUnique: jest.fn() },
    userSession: { updateMany: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const crypto = {
    comparePassword: jest.fn(() => Promise.resolve(true)),
    hashToken: jest.fn(() => Promise.resolve("hashed-refresh")),
  };
  const tokens = {
    verifyConfirm: jest.fn(() => Promise.resolve({ sub: "u1" })),
    signRefresh: jest.fn(() =>
      Promise.resolve({ token: "refresh-jwt", expiresAt: new Date(Date.now() + 3600_000) }),
    ),
    signAccess: jest.fn(() => Promise.resolve({ token: "access-jwt", expiresAt: "later" })),
  };
  const sessions = {
    findActiveByUser: jest.fn(() => Promise.resolve(null)),
    deactivateAllForUser: jest.fn(() =>
      Promise.resolve([
        { sessionId: "old-1", userId: "u1", organizationId: "org1" },
        { sessionId: "old-2", userId: "u1", organizationId: "org1" },
      ]),
    ),
    create: jest.fn(() => Promise.resolve({ id: "new-sid" })),
  };
  const realtime = { emitSessionStarted: jest.fn(), emitSessionEnded: jest.fn() };
  const service = new AuthService(
    prisma as never,
    crypto as never,
    tokens as never,
    sessions as never,
    makeConfig() as never,
    {} as never,
    {} as never,
    realtime as never,
  );
  const res = { cookie: jest.fn(), clearCookie: jest.fn() };
  const user = {
    id: "u1",
    email: "a@b.ro",
    passwordHash: "hash",
    role: "AGENT",
    status: "ACTIVE",
    organization_id: "org1",
    organization: { status: "ACTIVE" },
  };
  const ref = { userId: "u1", organizationId: "org1" };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue(user);
    prisma.$transaction.mockImplementation((arg: unknown) =>
      typeof arg === "function"
        ? (arg as (client: typeof tx) => Promise<unknown>)(tx)
        : Promise.resolve(arg),
    );
  });

  it("login emits session:updated (active) for the new session and keeps the HTTP body", async () => {
    const result = await service.login(
      { email: "a@b.ro", password: "pw" },
      {} as never,
      res as never,
    );

    expect(result).toEqual({ token: "access-jwt", expiresAt: "later" });
    expect(realtime.emitSessionStarted).toHaveBeenCalledWith({ ...ref, sessionId: "new-sid" });
    expect(realtime.emitSessionEnded).not.toHaveBeenCalled();
  });

  it("confirmOverride emits OVERRIDDEN per displaced session and starts the new one", async () => {
    const result = await service.confirmOverride(
      { confirmToken: "confirm-jwt" },
      {} as never,
      res as never,
    );

    expect(result).toEqual({ token: "access-jwt", expiresAt: "later" });
    expect(sessions.deactivateAllForUser).toHaveBeenCalledWith(tx, "u1");
    expect(realtime.emitSessionEnded).toHaveBeenCalledTimes(2);
    expect(realtime.emitSessionEnded).toHaveBeenCalledWith(
      { ...ref, sessionId: "old-1" },
      "OVERRIDDEN",
    );
    expect(realtime.emitSessionEnded).toHaveBeenCalledWith(
      { ...ref, sessionId: "old-2" },
      "OVERRIDDEN",
    );
    expect(realtime.emitSessionStarted).toHaveBeenCalledWith({ ...ref, sessionId: "new-sid" });
  });

  it("confirmOverride emits nothing when the transaction throws", async () => {
    prisma.$transaction.mockRejectedValue(new Error("db down"));

    await expect(
      service.confirmOverride({ confirmToken: "confirm-jwt" }, {} as never, res as never),
    ).rejects.toThrow("db down");
    expect(realtime.emitSessionEnded).not.toHaveBeenCalled();
    expect(realtime.emitSessionStarted).not.toHaveBeenCalled();
  });

  it("logout emits LOGOUT + session:updated for the caller's own session", async () => {
    prisma.$transaction.mockResolvedValue([{ count: 1 }, { count: 1 }]);

    await service.logout({ sub: "u1", sid: "s1", organization_id: "org1" }, res as never);

    expect(res.clearCookie).toHaveBeenCalled();
    expect(realtime.emitSessionEnded).toHaveBeenCalledWith({ ...ref, sessionId: "s1" }, "LOGOUT");
  });

  it("logout emits nothing when the session was already inactive", async () => {
    prisma.$transaction.mockResolvedValue([{ count: 0 }, { count: 0 }]);

    await service.logout({ sub: "u1", sid: "s1", organization_id: "org1" }, res as never);

    expect(realtime.emitSessionEnded).not.toHaveBeenCalled();
  });
});

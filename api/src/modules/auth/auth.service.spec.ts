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
  const sessions = { deactivateAllForUser: jest.fn() };
  const mail = { sendPasswordReset: jest.fn() };
  const passwordPolicy = { assert: jest.fn() };

  const service = new AuthService(
    prisma as never,
    crypto as never,
    tokens as never,
    sessions as never,
    makeConfig() as never,
    mail as never,
    passwordPolicy as never,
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
    });
  });
});

import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { User } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { UsersRepository } from "./users.repository";

function makePrismaMock() {
  return {
    user: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
  } as unknown as PrismaService;
}

describe("UsersRepository (reads)", () => {
  it("findMany delegates to prisma.user.findMany ordered by created_at desc", async () => {
    const prisma = makePrismaMock();
    (prisma.user.findMany as jest.Mock).mockResolvedValue([{ id: "u1" } as User]);
    const repo = new UsersRepository(prisma);

    const result = await repo.findMany({ organization_id: "org_1" });

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { organization_id: "org_1" },
      orderBy: { created_at: "desc" },
    });
    expect(result).toEqual([{ id: "u1" }]);
  });

  it("findById delegates to prisma.user.findUnique by id", async () => {
    const prisma = makePrismaMock();
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: "u1" } as User);
    const repo = new UsersRepository(prisma);

    const result = await repo.findById("u1");

    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: "u1" } });
    expect(result).toEqual({ id: "u1" });
  });

  it("findByEmail delegates to prisma.user.findUnique by email", async () => {
    const prisma = makePrismaMock();
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
    const repo = new UsersRepository(prisma);

    const result = await repo.findByEmail("nobody@example.com");

    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: "nobody@example.com" } });
    expect(result).toBeNull();
  });
});

function makeTxMock() {
  return {
    organization: { findUnique: jest.fn(), update: jest.fn() },
    user: { create: jest.fn() },
    passwordResetToken: { create: jest.fn() },
  };
}

function makePrismaMockWithTransaction(tx: ReturnType<typeof makeTxMock>) {
  return {
    user: { findMany: jest.fn(), findUnique: jest.fn() },
    $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(tx)),
  } as unknown as PrismaService;
}

describe("UsersRepository.createWithLimitCheck", () => {
  const baseInput = {
    organizationId: "org_1",
    email: "new@agent.ro",
    firstName: "New",
    lastName: "Agent",
    avatarInitials: "NA",
    role: "AGENT" as const,
    passwordHash: "hashed",
    resetTokenHash: "tokenhash",
    resetExpiresAt: new Date("2026-08-01T00:00:00.000Z"),
  };

  it("throws NotFoundException when the organization does not exist", async () => {
    const tx = makeTxMock();
    tx.organization.findUnique.mockResolvedValue(null);
    const prisma = makePrismaMockWithTransaction(tx);
    const repo = new UsersRepository(prisma);

    await expect(repo.createWithLimitCheck(baseInput)).rejects.toThrow(NotFoundException);
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it("throws 403 USER_LIMIT_REACHED at the limit and does not create the user", async () => {
    const tx = makeTxMock();
    tx.organization.findUnique.mockResolvedValue({
      name: "Acme SRL",
      maxUsers: 5,
      currentUserCount: 5,
    });
    const prisma = makePrismaMockWithTransaction(tx);
    const repo = new UsersRepository(prisma);

    await expect(repo.createWithLimitCheck(baseInput)).rejects.toMatchObject({
      response: { code: "USER_LIMIT_REACHED", maxUsers: 5, currentCount: 5 },
    });
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.organization.update).not.toHaveBeenCalled();
  });

  it("throws when currentUserCount exceeds maxUsers too (not just equal)", async () => {
    const tx = makeTxMock();
    tx.organization.findUnique.mockResolvedValue({
      name: "Acme SRL",
      maxUsers: 5,
      currentUserCount: 6,
    });
    const prisma = makePrismaMockWithTransaction(tx);
    const repo = new UsersRepository(prisma);

    await expect(repo.createWithLimitCheck(baseInput)).rejects.toThrow(ForbiddenException);
  });

  it("creates the user, the reset token, and increments currentUserCount when under the limit", async () => {
    const tx = makeTxMock();
    tx.organization.findUnique.mockResolvedValue({
      name: "Acme SRL",
      maxUsers: 5,
      currentUserCount: 2,
    });
    tx.user.create.mockResolvedValue({ id: "user_new", email: baseInput.email });
    tx.organization.update.mockResolvedValue({ name: "Acme SRL", maxUsers: 5, currentUserCount: 3 });
    const prisma = makePrismaMockWithTransaction(tx);
    const repo = new UsersRepository(prisma);

    const result = await repo.createWithLimitCheck(baseInput);

    expect(tx.user.create).toHaveBeenCalledWith({
      data: {
        email: baseInput.email,
        passwordHash: baseInput.passwordHash,
        firstName: baseInput.firstName,
        lastName: baseInput.lastName,
        avatarInitials: baseInput.avatarInitials,
        role: baseInput.role,
        status: "INVITED",
        organization_id: baseInput.organizationId,
      },
    });
    expect(tx.passwordResetToken.create).toHaveBeenCalledWith({
      data: {
        user_id: "user_new",
        tokenHash: baseInput.resetTokenHash,
        expiresAt: baseInput.resetExpiresAt,
      },
    });
    expect(tx.organization.update).toHaveBeenCalledWith({
      where: { id: baseInput.organizationId },
      data: { currentUserCount: { increment: 1 } },
      select: { name: true, maxUsers: true, currentUserCount: true },
    });
    expect(result.user).toEqual({ id: "user_new", email: baseInput.email });
    expect(result.organization).toEqual({ name: "Acme SRL", maxUsers: 5, currentUserCount: 3 });
  });
});

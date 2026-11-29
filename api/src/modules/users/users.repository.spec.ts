import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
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
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: "u1" });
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
    organization: { update: jest.fn() },
    user: {
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn(),
    },
    passwordResetToken: { create: jest.fn() },
  };
}

function makePrismaMockWithTransaction(tx: ReturnType<typeof makeTxMock>) {
  return {
    user: { findMany: jest.fn(), findUnique: jest.fn() },
    $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(tx)),
  } as unknown as PrismaService;
}

function setup() {
  const tx = makeTxMock();
  const repo = new UsersRepository(makePrismaMockWithTransaction(tx));
  return { tx, repo };
}

const INCREMENT = {
  where: { id: "org_1" },
  data: { currentUserCount: { increment: 1 } },
  select: { name: true, maxUsers: true, currentUserCount: true },
};
const DECREMENT = {
  where: { id: "org_1" },
  data: { currentUserCount: { decrement: 1 } },
  select: { maxUsers: true, currentUserCount: true },
};

describe("UsersRepository.createWithLimitCheck", () => {
  const inviteToken = {
    id: "jti_1",
    tokenHash: "tokenhash",
    expiresAt: new Date("2026-08-01T00:00:00.000Z"),
  };
  const baseInput = {
    userId: "user_new",
    organizationId: "org_1",
    email: "new@agent.ro",
    firstName: "New",
    lastName: "Agent",
    avatarInitials: "NA",
    role: "AGENT" as const,
    passwordHash: "hashed",
    inviteToken,
  };

  it("throws NotFoundException when the organization does not exist", async () => {
    const { tx, repo } = setup();
    tx.organization.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("missing", { code: "P2025", clientVersion: "x" }),
    );

    await expect(repo.createWithLimitCheck(baseInput)).rejects.toThrow(NotFoundException);
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it("throws 403 USER_LIMIT_REACHED when the increment overshoots and creates nothing", async () => {
    const { tx, repo } = setup();
    tx.organization.update.mockResolvedValue({ name: "Acme", maxUsers: 5, currentUserCount: 6 });

    await expect(repo.createWithLimitCheck(baseInput)).rejects.toMatchObject({
      response: {
        statusCode: 403,
        code: "USER_LIMIT_REACHED",
        message: "Organization has reached its user limit.",
        maxUsers: 5,
        currentCount: 5,
      },
    });
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it("is still 403 when the count was already over the limit", async () => {
    const { tx, repo } = setup();
    tx.organization.update.mockResolvedValue({ name: "Acme", maxUsers: 5, currentUserCount: 7 });

    await expect(repo.createWithLimitCheck(baseInput)).rejects.toThrow(ForbiddenException);
  });

  it("takes a seat, then creates the user with the pre-generated id and the invite token", async () => {
    const { tx, repo } = setup();
    tx.organization.update.mockResolvedValue({ name: "Acme", maxUsers: 5, currentUserCount: 3 });
    tx.user.create.mockResolvedValue({ id: "user_new", email: baseInput.email });

    const result = await repo.createWithLimitCheck(baseInput);

    expect(tx.organization.update).toHaveBeenCalledWith(INCREMENT);
    expect(tx.user.create).toHaveBeenCalledWith({
      data: {
        id: "user_new",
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
      data: { ...inviteToken, user_id: "user_new" },
    });
    expect(result.organization).toEqual({ name: "Acme", maxUsers: 5, currentUserCount: 3 });
  });
});

describe("UsersRepository.toggleStatus", () => {
  it("deactivating (ACTIVE -> INACTIVE) frees a seat without a limit check", async () => {
    const { tx, repo } = setup();
    tx.user.findUniqueOrThrow.mockResolvedValue({ id: "u1", status: "INACTIVE" });
    tx.organization.update.mockResolvedValue({ maxUsers: 5, currentUserCount: 2 });

    const result = await repo.toggleStatus("u1", "org_1", false);

    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: "u1", status: "ACTIVE" },
      data: { status: "INACTIVE" },
    });
    expect(tx.organization.update).toHaveBeenCalledWith(DECREMENT);
    expect(result).toEqual({
      user: { id: "u1", status: "INACTIVE" },
      organization: { maxUsers: 5, currentUserCount: 2 },
    });
  });

  it("reactivating (INACTIVE -> ACTIVE) under the limit takes a seat", async () => {
    const { tx, repo } = setup();
    tx.organization.update.mockResolvedValue({ name: "Acme", maxUsers: 5, currentUserCount: 4 });
    tx.user.findUniqueOrThrow.mockResolvedValue({ id: "u1", status: "ACTIVE" });

    const result = await repo.toggleStatus("u1", "org_1", true);

    expect(tx.organization.update).toHaveBeenCalledWith(INCREMENT);
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: "u1", status: "INACTIVE" },
      data: { status: "ACTIVE" },
    });
    expect(result.organization).toEqual({ maxUsers: 5, currentUserCount: 4 });
  });

  it("reactivating at the limit throws 403 USER_LIMIT_REACHED and never touches the user row", async () => {
    const { tx, repo } = setup();
    tx.organization.update.mockResolvedValue({ name: "Acme", maxUsers: 5, currentUserCount: 6 });

    await expect(repo.toggleStatus("u1", "org_1", true)).rejects.toMatchObject({
      response: { code: "USER_LIMIT_REACHED", maxUsers: 5, currentCount: 5 },
    });
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it("throws 409 when the user's status changed concurrently", async () => {
    const { tx, repo } = setup();
    tx.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(repo.toggleStatus("u1", "org_1", false)).rejects.toThrow(ConflictException);
    expect(tx.organization.update).not.toHaveBeenCalled();
  });

  it("skips the organization update entirely for a platform-level user (organizationId null)", async () => {
    const { tx, repo } = setup();
    tx.user.findUniqueOrThrow.mockResolvedValue({ id: "sysadmin1", status: "INACTIVE" });

    const result = await repo.toggleStatus("sysadmin1", null, false);

    expect(tx.organization.update).not.toHaveBeenCalled();
    expect(result.organization).toBeNull();
  });
});

describe("UsersRepository.remove", () => {
  it.each(["ACTIVE", "INVITED"] as const)(
    "sets status REMOVED and frees a seat for a previously %s user",
    async (previousStatus) => {
      const { tx, repo } = setup();
      tx.user.findUniqueOrThrow.mockResolvedValue({ id: "u1", status: "REMOVED" });
      tx.organization.update.mockResolvedValue({ maxUsers: 5, currentUserCount: 1 });

      const result = await repo.remove("u1", "org_1", previousStatus);

      expect(tx.user.updateMany).toHaveBeenCalledWith({
        where: { id: "u1", status: previousStatus },
        data: { status: "REMOVED" },
      });
      expect(tx.organization.update).toHaveBeenCalledWith(DECREMENT);
      expect(result.organization).toEqual({ maxUsers: 5, currentUserCount: 1 });
    },
  );

  it("does not decrement again for a previously INACTIVE user (seat already freed)", async () => {
    const { tx, repo } = setup();
    tx.user.findUniqueOrThrow.mockResolvedValue({ id: "u1", status: "REMOVED" });

    const result = await repo.remove("u1", "org_1", "INACTIVE");

    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: "u1", status: "INACTIVE" },
      data: { status: "REMOVED" },
    });
    expect(tx.organization.update).not.toHaveBeenCalled();
    expect(result.organization).toBeNull();
  });

  it("throws 409 and frees nothing when the status changed since it was read", async () => {
    const { tx, repo } = setup();
    tx.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(repo.remove("u1", "org_1", "ACTIVE")).rejects.toThrow(ConflictException);
    expect(tx.organization.update).not.toHaveBeenCalled();
  });

  it("skips the organization update for a platform-level user (organizationId null)", async () => {
    const { tx, repo } = setup();
    tx.user.findUniqueOrThrow.mockResolvedValue({ id: "sysadmin1", status: "REMOVED" });

    const result = await repo.remove("sysadmin1", null, "ACTIVE");

    expect(tx.organization.update).not.toHaveBeenCalled();
    expect(result.organization).toBeNull();
  });
});

describe("UsersRepository.restore", () => {
  it("takes a seat and moves REMOVED -> ACTIVE", async () => {
    const { tx, repo } = setup();
    tx.organization.update.mockResolvedValue({ name: "Acme", maxUsers: 5, currentUserCount: 4 });
    tx.user.findUniqueOrThrow.mockResolvedValue({ id: "u1", status: "ACTIVE" });

    const result = await repo.restore("u1", "org_1");

    expect(tx.organization.update).toHaveBeenCalledWith(INCREMENT);
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: "u1", status: "REMOVED" },
      data: { status: "ACTIVE" },
    });
    expect(result).toEqual({
      user: { id: "u1", status: "ACTIVE" },
      organization: { maxUsers: 5, currentUserCount: 4 },
    });
  });

  it("throws 403 USER_LIMIT_REACHED at the limit and never touches the user row", async () => {
    const { tx, repo } = setup();
    tx.organization.update.mockResolvedValue({ name: "Acme", maxUsers: 5, currentUserCount: 6 });

    await expect(repo.restore("u1", "org_1")).rejects.toMatchObject({
      response: {
        statusCode: 403,
        code: "USER_LIMIT_REACHED",
        message: "Organization has reached its user limit.",
        maxUsers: 5,
        currentCount: 5,
      },
    });
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it("throws 409 when a concurrent restore already moved the user (seat rolled back)", async () => {
    const { tx, repo } = setup();
    tx.organization.update.mockResolvedValue({ name: "Acme", maxUsers: 5, currentUserCount: 4 });
    tx.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(repo.restore("u1", "org_1")).rejects.toThrow(ConflictException);
  });
});

describe("UsersRepository profile and invite token", () => {
  it("updateProfile delegates to prisma.user.update with the given fields", async () => {
    const prisma = makePrismaMockWithTransaction(makeTxMock());
    const update = jest.fn().mockResolvedValue({ id: "u1" });
    (prisma.user as unknown as { update: jest.Mock }).update = update;
    const repo = new UsersRepository(prisma);

    await repo.updateProfile("u1", { firstName: "A", lastName: "B", avatarInitials: "AB" });

    expect(update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { firstName: "A", lastName: "B", avatarInitials: "AB" },
    });
  });

  it("replaceInviteToken deletes unused tokens and creates the new one in one transaction", async () => {
    const deleteMany = jest.fn().mockReturnValue("delete-op");
    const create = jest.fn().mockReturnValue("create-op");
    const $transaction = jest.fn().mockResolvedValue([]);
    const prisma = {
      passwordResetToken: { deleteMany, create },
      $transaction,
    } as unknown as PrismaService;
    const repo = new UsersRepository(prisma);
    const token = { id: "jti_2", tokenHash: "hash", expiresAt: new Date("2026-12-06") };

    await repo.replaceInviteToken("u1", token);

    expect(deleteMany).toHaveBeenCalledWith({ where: { user_id: "u1", usedAt: null } });
    expect(create).toHaveBeenCalledWith({ data: { ...token, user_id: "u1" } });
    expect($transaction).toHaveBeenCalledWith(["delete-op", "create-op"]);
  });
});

describe("UsersRepository.updateRole", () => {
  it("delegates to prisma.user.update with the new role", async () => {
    const prisma = makePrismaMockWithTransaction(makeTxMock());
    (prisma.user as unknown as { update: jest.Mock }).update = jest
      .fn()
      .mockResolvedValue({ id: "u1", role: "PUBLISHING_MANAGER" });
    const repo = new UsersRepository(prisma);

    const result = await repo.updateRole("u1", "PUBLISHING_MANAGER");

    expect((prisma.user as unknown as { update: jest.Mock }).update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { role: "PUBLISHING_MANAGER" },
    });
    expect(result).toEqual({ id: "u1", role: "PUBLISHING_MANAGER" });
  });
});

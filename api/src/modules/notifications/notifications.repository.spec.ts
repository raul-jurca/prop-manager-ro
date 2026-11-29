import { NotificationsRepository, buildNotificationWhere } from "./notifications.repository";
import { PrismaService } from "../../prisma/prisma.service";

function prismaMock() {
  return {
    tenant: {
      notification: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        updateMany: jest.fn(),
        findFirst: jest.fn(),
        deleteMany: jest.fn(),
      },
    },
  };
}

describe("NotificationsRepository", () => {
  it("creates a notification with the explicit organization_id, including null", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.create.mockResolvedValue({ id: "n1" });
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    await repo.create({
      userId: "u1",
      organizationId: null,
      type: "GENERIC",
      title: "Hi",
      body: "Body",
    });

    expect(prisma.tenant.notification.create).toHaveBeenCalledWith({
      data: {
        user_id: "u1",
        organization_id: null,
        type: "GENERIC",
        title: "Hi",
        body: "Body",
        payload: undefined,
      },
    });
  });

  it("filters by readAt: null when read is false", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.findMany.mockResolvedValue([]);
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    await repo.findManyForUser("u1", { read: false, skip: 0, take: 20 });

    expect(prisma.tenant.notification.findMany).toHaveBeenCalledWith({
      where: { user_id: "u1", readAt: null },
      orderBy: { created_at: "desc" },
      skip: 0,
      take: 20,
    });
  });

  it("omits the readAt filter when read is not set", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.findMany.mockResolvedValue([]);
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    await repo.findManyForUser("u1", { skip: 10, take: 5 });

    expect(prisma.tenant.notification.findMany).toHaveBeenCalledWith({
      where: { user_id: "u1" },
      orderBy: { created_at: "desc" },
      skip: 10,
      take: 5,
    });
  });

  it("returns null from markRead when nothing matched (missing or not owned)", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.updateMany.mockResolvedValue({ count: 0 });
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    const result = await repo.markRead("missing", "u1");

    expect(result).toBeNull();
    expect(prisma.tenant.notification.findFirst).not.toHaveBeenCalled();
  });

  it("re-fetches and returns the row from markRead when the update matched", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.updateMany.mockResolvedValue({ count: 1 });
    prisma.tenant.notification.findFirst.mockResolvedValue({ id: "n1", readAt: new Date() });
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    const result = await repo.markRead("n1", "u1");

    expect(prisma.tenant.notification.updateMany).toHaveBeenCalledWith({
      where: { id: "n1", user_id: "u1" },
      data: { readAt: expect.any(Date) },
    });
    expect(result).toEqual({ id: "n1", readAt: expect.any(Date) });
  });

  it("returns false from remove when nothing was deleted", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.deleteMany.mockResolvedValue({ count: 0 });
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    expect(await repo.remove("missing", "u1")).toBe(false);
  });

  it("counts the caller's unread rows", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.count.mockResolvedValue(4);
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    expect(await repo.countUnread("u1")).toBe(4);
    expect(prisma.tenant.notification.count).toHaveBeenCalledWith({
      where: { user_id: "u1", readAt: null },
    });
  });

  it("removeRead deletes only the caller's read rows and returns the count", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.deleteMany.mockResolvedValue({ count: 3 });
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    expect(await repo.removeRead("u1")).toBe(3);
    expect(prisma.tenant.notification.deleteMany).toHaveBeenCalledWith({
      where: { user_id: "u1", readAt: { not: null } },
    });
  });
});

describe("buildNotificationWhere", () => {
  it("scopes to the user only when no filter is set", () => {
    expect(buildNotificationWhere("u1", {})).toEqual({ user_id: "u1" });
  });

  it("maps read=true to readAt not null", () => {
    expect(buildNotificationWhere("u1", { read: true })).toEqual({
      user_id: "u1",
      readAt: { not: null },
    });
  });

  it("maps types to type IN and ignores an empty list", () => {
    expect(
      buildNotificationWhere("u1", { read: false, types: ["GENERIC", "LISTING_RETURNED"] }),
    ).toEqual({ user_id: "u1", readAt: null, type: { in: ["GENERIC", "LISTING_RETURNED"] } });
    expect(buildNotificationWhere("u1", { types: [] })).toEqual({ user_id: "u1" });
  });
});

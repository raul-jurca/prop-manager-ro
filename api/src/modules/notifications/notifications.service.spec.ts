import { NotFoundException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { NotificationsQueryDto } from "./dto/notifications-query.dto";
import { NotificationsRepository } from "./notifications.repository";
import { NotificationsService } from "./notifications.service";
import { RealtimeService } from "../realtime/realtime.service";

function repoMock() {
  return {
    create: jest.fn(),
    findManyForUser: jest.fn(),
    countForUser: jest.fn(),
    markRead: jest.fn(),
    markAllRead: jest.fn(),
    remove: jest.fn(),
  };
}

describe("NotificationsService", () => {
  it("creates a notification and emits notification:new via RealtimeService", async () => {
    const repo = repoMock();
    const notification = { id: "n1", user_id: "u1" };
    repo.create.mockResolvedValue(notification);
    const realtime = { emitNotificationNew: jest.fn() } as unknown as RealtimeService;
    const service = new NotificationsService(repo as unknown as NotificationsRepository, realtime);

    const result = await service.create({
      userId: "u1",
      organizationId: "org1",
      type: "GENERIC",
      title: "Hi",
      body: "Body",
    });

    expect(repo.create).toHaveBeenCalledWith({
      userId: "u1",
      organizationId: "org1",
      type: "GENERIC",
      title: "Hi",
      body: "Body",
      payload: undefined,
    });
    expect(result).toBe(notification);
    expect(realtime.emitNotificationNew).toHaveBeenCalledWith("u1", notification);
  });

  it("does not throw when RealtimeService is not injected (Realtime module not yet built)", async () => {
    const repo = repoMock();
    repo.create.mockResolvedValue({ id: "n1", user_id: "u1" });
    const service = new NotificationsService(repo as unknown as NotificationsRepository, undefined);

    await expect(
      service.create({
        userId: "u1",
        organizationId: null,
        type: "GENERIC",
        title: "Hi",
        body: "Body",
      }),
    ).resolves.toEqual({ id: "n1", user_id: "u1" });
  });

  it("passes unreadOnly=true to the repository when ?unread=1, and computes meta", async () => {
    const repo = repoMock();
    repo.findManyForUser.mockResolvedValue([{ id: "n1" }]);
    repo.countForUser.mockResolvedValue(1);
    const service = new NotificationsService(repo as unknown as NotificationsRepository);

    const query = plainToInstance(NotificationsQueryDto, { unread: "1", page: "2", limit: "10" });
    const page = await service.listForUser("u1", query);

    expect(repo.findManyForUser).toHaveBeenCalledWith("u1", {
      unreadOnly: true,
      skip: 10,
      take: 10,
    });
    expect(repo.countForUser).toHaveBeenCalledWith("u1", { unreadOnly: true });
    expect(page).toEqual({ data: [{ id: "n1" }], meta: { total: 1, page: 2, limit: 10 } });
  });

  it("passes unreadOnly=false when ?unread is absent", async () => {
    const repo = repoMock();
    repo.findManyForUser.mockResolvedValue([]);
    repo.countForUser.mockResolvedValue(0);
    const service = new NotificationsService(repo as unknown as NotificationsRepository);

    const query = plainToInstance(NotificationsQueryDto, {});
    await service.listForUser("u1", query);

    expect(repo.findManyForUser).toHaveBeenCalledWith("u1", {
      unreadOnly: false,
      skip: 0,
      take: 20,
    });
    expect(repo.countForUser).toHaveBeenCalledWith("u1", { unreadOnly: false });
  });

  it("throws NotFoundException when marking a missing/non-owned notification as read", async () => {
    const repo = repoMock();
    repo.markRead.mockResolvedValue(null);
    const service = new NotificationsService(repo as unknown as NotificationsRepository);

    await expect(service.markRead("missing", "u1")).rejects.toThrow(NotFoundException);
  });

  it("throws NotFoundException when removing a missing/non-owned notification", async () => {
    const repo = repoMock();
    repo.remove.mockResolvedValue(false);
    const service = new NotificationsService(repo as unknown as NotificationsRepository);

    await expect(service.remove("missing", "u1")).rejects.toThrow(NotFoundException);
  });
});

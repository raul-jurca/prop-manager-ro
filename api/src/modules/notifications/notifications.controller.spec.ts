import { NotificationsController } from "./notifications.controller";
import { NotificationsService } from "./notifications.service";
import { NotificationsQueryDto } from "./dto/notifications-query.dto";
import { AccessTokenPayload } from "../auth/auth.types";

function user(): AccessTokenPayload {
  return {
    sub: "u1",
    email: "a@b.ro",
    role: "AGENT",
    organization_id: "org1",
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

function serviceMock() {
  return {
    listForUser: jest.fn(),
    markRead: jest.fn(),
    markAllRead: jest.fn(),
    remove: jest.fn(),
    removeRead: jest.fn(),
  };
}

describe("NotificationsController", () => {
  it("delegates GET / to notifications.listForUser scoped to the caller", async () => {
    const service = serviceMock();
    const page = { data: [], meta: { total: 0, page: 1, limit: 20 } };
    service.listForUser.mockResolvedValue(page);
    const controller = new NotificationsController(service as unknown as NotificationsService);
    const query = new NotificationsQueryDto();

    const result = await controller.list(user(), query);

    expect(service.listForUser).toHaveBeenCalledWith("u1", query);
    expect(result).toBe(page);
  });

  it("delegates POST /:id/read to notifications.markRead scoped to the caller", async () => {
    const service = serviceMock();
    const notification = { id: "n1" };
    service.markRead.mockResolvedValue(notification);
    const controller = new NotificationsController(service as unknown as NotificationsService);

    const result = await controller.markRead("n1", user());

    expect(service.markRead).toHaveBeenCalledWith("n1", "u1");
    expect(result).toBe(notification);
  });

  it("delegates POST /read-all to notifications.markAllRead scoped to the caller", async () => {
    const service = serviceMock();
    service.markAllRead.mockResolvedValue(undefined);
    const controller = new NotificationsController(service as unknown as NotificationsService);

    await controller.markAllRead(user());

    expect(service.markAllRead).toHaveBeenCalledWith("u1");
  });

  it("delegates DELETE /:id to notifications.remove scoped to the caller", async () => {
    const service = serviceMock();
    service.remove.mockResolvedValue(undefined);
    const controller = new NotificationsController(service as unknown as NotificationsService);

    await controller.remove("n1", user());

    expect(service.remove).toHaveBeenCalledWith("n1", "u1");
  });

  it("delegates DELETE /read to notifications.removeRead scoped to the caller", async () => {
    const service = serviceMock();
    service.removeRead.mockResolvedValue(2);
    const controller = new NotificationsController(service as unknown as NotificationsService);

    await expect(controller.removeRead(user())).resolves.toBeUndefined();

    expect(service.removeRead).toHaveBeenCalledWith("u1");
  });

  it("declares DELETE /read before DELETE /:id so the literal route wins", () => {
    const names = Object.getOwnPropertyNames(NotificationsController.prototype);
    expect(names.indexOf("removeRead")).toBeLessThan(names.indexOf("remove"));
  });
});

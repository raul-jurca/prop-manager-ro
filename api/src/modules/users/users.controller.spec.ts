import { AccessTokenPayload } from "../auth/auth.types";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";

function makeServiceMock() {
  return {
    list: jest.fn(),
    getById: jest.fn(),
    invite: jest.fn(),
    updateRole: jest.fn(),
    toggleStatus: jest.fn(),
    remove: jest.fn(),
    update: jest.fn(),
    resendInvite: jest.fn(),
    restore: jest.fn(),
  } as unknown as jest.Mocked<UsersService>;
}

const caller: AccessTokenPayload = {
  sub: "u1",
  email: "a@b.ro",
  role: "ORG_ADMIN",
  organization_id: "org_1",
  sid: "s1",
  type: "access",
  iat: 0,
  exp: 0,
};

describe("UsersController", () => {
  it("list delegates to service.list with the query organizationId", () => {
    const service = makeServiceMock();
    const controller = new UsersController(service);

    controller.list(caller, { organizationId: "org_9" });

    expect(service.list).toHaveBeenCalledWith(caller, "org_9");
  });

  it("getById delegates to service.getById", () => {
    const service = makeServiceMock();
    const controller = new UsersController(service);

    controller.getById(caller, "u1");

    expect(service.getById).toHaveBeenCalledWith(caller, "u1");
  });

  it("invite delegates to service.invite", () => {
    const service = makeServiceMock();
    const controller = new UsersController(service);
    const dto = { name: "N", email: "n@n.ro", role: "AGENT", organization_id: "org_1" } as never;

    controller.invite(caller, dto);

    expect(service.invite).toHaveBeenCalledWith(caller, dto);
  });

  it("updateRole delegates to service.updateRole", () => {
    const service = makeServiceMock();
    const controller = new UsersController(service);
    const dto = { role: "PUBLISHING_MANAGER" } as never;

    controller.updateRole(caller, "u2", dto);

    expect(service.updateRole).toHaveBeenCalledWith(caller, "u2", dto);
  });

  it("toggleStatus delegates to service.toggleStatus", () => {
    const service = makeServiceMock();
    const controller = new UsersController(service);

    controller.toggleStatus(caller, "u3");

    expect(service.toggleStatus).toHaveBeenCalledWith(caller, "u3");
  });

  it("remove delegates to service.remove", () => {
    const service = makeServiceMock();
    const controller = new UsersController(service);

    controller.remove(caller, "u4");

    expect(service.remove).toHaveBeenCalledWith(caller, "u4");
  });

  it("update delegates to service.update", () => {
    const service = makeServiceMock();
    const controller = new UsersController(service);
    const dto = { name: "New Name", phone: null, mfaMethod: "phone" } as never;

    controller.update(caller, "u5", dto);

    expect(service.update).toHaveBeenCalledWith(caller, "u5", dto);
  });

  it("resendInvite delegates to service.resendInvite", () => {
    const service = makeServiceMock();
    const controller = new UsersController(service);

    controller.resendInvite(caller, "u6");

    expect(service.resendInvite).toHaveBeenCalledWith(caller, "u6");
  });

  it("restore delegates to service.restore", () => {
    const service = makeServiceMock();
    const controller = new UsersController(service);

    controller.restore(caller, "u7");

    expect(service.restore).toHaveBeenCalledWith(caller, "u7");
  });
});

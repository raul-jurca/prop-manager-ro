import { Role } from "@prisma/client";
import { ApprovalsController } from "./approvals.controller";
import { ApprovalsService } from "./approvals.service";
import { AccessTokenPayload } from "../auth/auth.types";

describe("ApprovalsController", () => {
  const user: AccessTokenPayload = {
    sub: "user_1",
    email: "manager@example.ro",
    role: Role.PUBLISHING_MANAGER,
    organization_id: "org_1",
    sid: "session_1",
    type: "access",
    iat: 0,
    exp: 0,
  };

  function build() {
    const service = {
      getQueue: jest.fn(),
      approve: jest.fn(),
      returnToAgent: jest.fn(),
      suspend: jest.fn(),
      publish: jest.fn(),
    } as unknown as jest.Mocked<ApprovalsService>;
    const controller = new ApprovalsController(service);
    return { service, controller };
  }

  it("getQueue delegates to the service", async () => {
    const { service, controller } = build();
    (service.getQueue as jest.Mock).mockResolvedValue([{ id: "listing_1" }]);

    const result = await controller.getQueue();

    expect(service.getQueue).toHaveBeenCalledWith();
    expect(result).toEqual([{ id: "listing_1" }]);
  });

  it("approve delegates to the service with actorId/role from the JWT and org from the tenant context", async () => {
    const { service, controller } = build();
    (service.approve as jest.Mock).mockResolvedValue({ id: "listing_1", status: "APPROVED" });

    const result = await controller.approve("listing_1", "org_1", user);

    expect(service.approve).toHaveBeenCalledWith("listing_1", "org_1", {
      actorId: "user_1",
      role: Role.PUBLISHING_MANAGER,
    });
    expect(result).toEqual({ id: "listing_1", status: "APPROVED" });
  });

  it("returnToAgent delegates to the service with the DTO reason", async () => {
    const { service, controller } = build();
    const reason = "Photos are blurry and the house rules section is empty.";

    await controller.returnToAgent("listing_1", { reason }, "org_1", user);

    expect(service.returnToAgent).toHaveBeenCalledWith(
      "listing_1",
      "org_1",
      { actorId: "user_1", role: Role.PUBLISHING_MANAGER },
      reason,
    );
  });

  it("suspend delegates to the service with the DTO reason", async () => {
    const { service, controller } = build();
    const reason = "Owner requested a temporary pause.";

    await controller.suspend("listing_1", { reason }, "org_1", user);

    expect(service.suspend).toHaveBeenCalledWith(
      "listing_1",
      "org_1",
      { actorId: "user_1", role: Role.PUBLISHING_MANAGER },
      reason,
    );
  });

  it("publish delegates to the service", async () => {
    const { service, controller } = build();
    (service.publish as jest.Mock).mockResolvedValue({ id: "listing_1", status: "LIVE" });

    const result = await controller.publish("listing_1", "org_1", user);

    expect(service.publish).toHaveBeenCalledWith("listing_1", "org_1", {
      actorId: "user_1",
      role: Role.PUBLISHING_MANAGER,
    });
    expect(result).toEqual({ id: "listing_1", status: "LIVE" });
  });
});

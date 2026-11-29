import { Role } from "@prisma/client";
import { CHECK_ABILITIES_KEY } from "../../common/decorators/check-abilities.decorator";
import { ROLES_KEY } from "../../common/decorators/roles.decorator";
import { AUDIT_KEY } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { BookingsController } from "./bookings.controller";
import { BookingsService } from "./bookings.service";

type Handler = keyof BookingsController;

function meta(handler: Handler, key: string): unknown {
  return Reflect.getMetadata(key, BookingsController.prototype[handler]);
}

const READ = [
  Role.SYSTEM_ADMINISTRATOR,
  Role.ORG_ADMIN,
  Role.PUBLISHING_MANAGER,
  Role.AGENT,
  Role.OWNER,
];
const WRITE = [Role.SYSTEM_ADMINISTRATOR, Role.ORG_ADMIN, Role.PUBLISHING_MANAGER];

describe("BookingsController metadata", () => {
  it.each<Handler>(["list", "calendar", "get"])("%s: read roles + read Booking, no audit", (h) => {
    expect(meta(h, ROLES_KEY)).toEqual(READ);
    expect(meta(h, CHECK_ABILITIES_KEY)).toEqual([{ action: "read", subject: "Booking" }]);
    expect(meta(h, AUDIT_KEY)).toBeUndefined();
  });

  it.each<[Handler, string, string]>([
    ["create", "create", "booking.create"],
    ["update", "update", "booking.update"],
    ["cancel", "update", "booking.cancel"],
  ])("%s: write roles, %s Booking, audited as %s", (h, action, audit) => {
    expect(meta(h, ROLES_KEY)).toEqual(WRITE);
    expect(meta(h, CHECK_ABILITIES_KEY)).toEqual([{ action, subject: "Booking" }]);
    expect(meta(h, AUDIT_KEY)).toEqual({ action: audit, entity: "Booking", enveloped: true });
  });
});

describe("BookingsController", () => {
  const service = {
    list: jest.fn(),
    calendar: jest.fn(),
    get: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    cancel: jest.fn(),
  };
  const controller = new BookingsController(service as unknown as BookingsService);
  const caller = { sub: "u1", role: Role.ORG_ADMIN } as AccessTokenPayload;

  it("returns the list page as-is and wraps single rows in { data }", async () => {
    const page = { data: [], meta: { total: 0, page: 1, limit: 20 } };
    service.list.mockResolvedValue(page);
    service.get.mockResolvedValue({ id: "b1" });
    service.create.mockResolvedValue({ id: "b2" });
    service.cancel.mockResolvedValue({ id: "b3" });

    expect(await controller.list(caller, "org1", {} as never)).toBe(page);
    expect(await controller.get(caller, "org1", "b1")).toEqual({ data: { id: "b1" } });
    expect(await controller.create("org1", {} as never)).toEqual({ data: { id: "b2" } });
    expect(await controller.cancel("org1", "b3", {})).toEqual({ data: { id: "b3" } });
    expect(service.cancel).toHaveBeenCalledWith("org1", "b3", {});
  });
});

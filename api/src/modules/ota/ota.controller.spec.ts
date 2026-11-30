import { Role } from "@prisma/client";
import { CHECK_ABILITIES_KEY } from "../../common/decorators/check-abilities.decorator";
import { ROLES_KEY } from "../../common/decorators/roles.decorator";
import { OtaController } from "./ota.controller";

describe("OtaController", () => {
  const ota = {
    getChannels: jest.fn(),
    connect: jest.fn(),
    resync: jest.fn(),
    disconnect: jest.fn(),
    getAdapterInfo: jest.fn(),
  };
  const controller = new OtaController(ota as never);

  beforeEach(() => jest.clearAllMocks());

  it("GET channels wraps groups in { data }", async () => {
    ota.getChannels.mockResolvedValue([{ listingId: "l1", title: "V", channels: [] }]);
    expect(await controller.channels()).toEqual({
      data: [{ listingId: "l1", title: "V", channels: [] }],
    });
  });

  it("connect forwards org + listing + dto and wraps the row", async () => {
    const dto = { platform: "Booking", credentials: {} } as never;
    ota.connect.mockResolvedValue({ id: "o1" });
    const res = await controller.connect("l1", dto, "org-1");
    expect(ota.connect).toHaveBeenCalledWith("org-1", "l1", dto);
    expect(res).toEqual({ data: { id: "o1" } });
  });

  it("resync forwards the platform from the dto", async () => {
    ota.resync.mockResolvedValue({ id: "o1" });
    await controller.resync("l1", { platform: "Airbnb" } as never, "org-1");
    expect(ota.resync).toHaveBeenCalledWith("org-1", "l1", "Airbnb");
  });

  it("disconnect delegates to the service", async () => {
    await controller.disconnect("l1", "Booking");
    expect(ota.disconnect).toHaveBeenCalledWith("l1", "Booking");
  });

  it("GET adapter wraps the adapter info in { data }", () => {
    const info = { mode: "sandbox", webhooksEnabled: false, platforms: ["Booking"] };
    ota.getAdapterInfo.mockReturnValue(info);
    expect(controller.adapter()).toEqual({ data: info });
  });

  it("GET adapter is PM-only with read OtaSync", () => {
    const handler = Object.getOwnPropertyDescriptor(OtaController.prototype, "adapter")
      ?.value as object;
    expect(Reflect.getMetadata("path", handler)).toBe("adapter");
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([Role.PUBLISHING_MANAGER]);
    expect(Reflect.getMetadata(CHECK_ABILITIES_KEY, handler)).toEqual([
      { action: "read", subject: "OtaSync" },
    ]);
  });
});

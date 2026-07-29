import { OtaController } from "./ota.controller";

describe("OtaController", () => {
  const ota = {
    getChannels: jest.fn(),
    connect: jest.fn(),
    resync: jest.fn(),
    disconnect: jest.fn(),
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
    await controller.disconnect("l1", "Booking" as never);
    expect(ota.disconnect).toHaveBeenCalledWith("l1", "Booking");
  });
});

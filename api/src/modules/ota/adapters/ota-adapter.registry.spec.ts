import { OtaPlatform } from "@prisma/client";
import { OtaAdapterError, OtaAdapterMode, OtaChannelAdapter } from "./ota-channel-adapter";
import { OtaAdapterRegistry } from "./ota-adapter.registry";

const fake = (platform: OtaPlatform, mode: OtaAdapterMode = "sandbox"): OtaChannelAdapter => ({
  platform,
  mode,
  webhooksEnabled: false,
  pushListing: jest.fn(),
  unpublishListing: jest.fn(),
  verifyWebhook: jest.fn(),
  parseWebhook: jest.fn(),
});

describe("OtaAdapterRegistry", () => {
  it("returns the adapter registered for a platform", () => {
    const booking = fake("Booking");
    const airbnb = fake("Airbnb");
    const registry = new OtaAdapterRegistry([booking, airbnb]);
    expect(registry.get("Booking")).toBe(booking);
    expect(registry.get("Airbnb")).toBe(airbnb);
    expect(registry.list()).toEqual([booking, airbnb]);
  });

  it("find returns the adapter, or undefined instead of throwing", () => {
    const booking = fake("Booking");
    const registry = new OtaAdapterRegistry([booking]);
    expect(registry.find("Booking")).toBe(booking);
    expect(registry.find("VRBO")).toBeUndefined();
  });

  it("throws a non-retryable OtaAdapterError for a missing platform", () => {
    const registry = new OtaAdapterRegistry([fake("Booking")]);
    let error: unknown;
    try {
      registry.get("VRBO");
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(OtaAdapterError);
    expect(error).toMatchObject({ message: "No adapter for VRBO", retryable: false });
  });

  it("reports the mode: uniform, mixed, or sandbox when empty", () => {
    expect(new OtaAdapterRegistry([fake("Booking"), fake("Airbnb")]).mode()).toBe("sandbox");
    expect(new OtaAdapterRegistry([fake("Booking", "live")]).mode()).toBe("live");
    expect(new OtaAdapterRegistry([fake("Booking"), fake("Airbnb", "live")]).mode()).toBe("mixed");
    expect(new OtaAdapterRegistry([]).mode()).toBe("sandbox");
  });
});

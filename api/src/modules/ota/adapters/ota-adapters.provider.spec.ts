import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { buildOtaAdapters } from "./ota-adapters.provider";
import { SandboxOtaAdapter } from "./sandbox-ota.adapter";

// A plain stub: ConfigService.get would fall back to the test process's real env.
const config = (env: Record<string, unknown>) =>
  ({ get: (key: string) => env[key] }) as unknown as ConfigService;

const LISTING = {
  listingId: "list-1",
  organizationId: "org-1",
  title: "Vila",
  description: null,
  propertyName: "Vila",
  city: null,
  basePrice: null,
  currency: "RON",
  photoUrls: ["https://p/1.jpg"],
  amenities: [],
};
const push = (adapter: { pushListing: SandboxOtaAdapter["pushListing"] }) =>
  adapter.pushListing({ otaSyncId: "o", trigger: "publish", externalId: null, listing: LISTING });

describe("buildOtaAdapters", () => {
  it("defaults: one sandbox adapter per platform, webhooks off, nothing fails", async () => {
    const adapters = buildOtaAdapters(config({}));
    expect(adapters.map((a) => a.platform)).toEqual(["Booking", "Airbnb", "VRBO", "Expedia"]);
    expect(adapters.every((a) => a instanceof SandboxOtaAdapter)).toBe(true);
    expect(adapters.every((a) => a.mode === "sandbox" && !a.webhooksEnabled)).toBe(true);
    for (const adapter of adapters) await expect(push(adapter)).resolves.toBeDefined();
  });

  it("applies the fail list and the webhook secret", async () => {
    const adapters = buildOtaAdapters(
      config({
        OTA_SANDBOX_FAIL_PLATFORMS: " VRBO, ,Expedia",
        OTA_SANDBOX_WEBHOOK_SECRET: "a-long-enough-secret",
      }),
    );
    const byPlatform = Object.fromEntries(adapters.map((a) => [a.platform, a]));
    await expect(push(byPlatform.Booking)).resolves.toBeDefined();
    await expect(push(byPlatform.VRBO)).rejects.toMatchObject({ retryable: true });
    await expect(push(byPlatform.Expedia)).rejects.toMatchObject({ retryable: true });
    expect(adapters.every((a) => a.webhooksEnabled)).toBe(true);
  });

  it("treats an empty secret as unset", () => {
    const adapters = buildOtaAdapters(config({ OTA_SANDBOX_WEBHOOK_SECRET: "" }));
    expect(adapters.some((a) => a.webhooksEnabled)).toBe(false);
  });

  it("warns when production runs on the sandbox, and only then", () => {
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    try {
      buildOtaAdapters(config({ NODE_ENV: "development" }));
      expect(warn).not.toHaveBeenCalled();
      buildOtaAdapters(config({ NODE_ENV: "production" }));
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("SANDBOX mode"));
    } finally {
      warn.mockRestore();
    }
  });
});

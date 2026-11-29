import { describe, expect, it, vi } from "vitest";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { organizationsService } = await import("@/services/organizations.service");
const { getOrganization } = await import("@/data/mockData");

describe("organizationsService (mock mode)", () => {
  it("getById resolves an auth org id to its system organization", async () => {
    await expect(organizationsService.getById("org-1")).resolves.toMatchObject({
      id: "sysorg-1",
    });
    await expect(organizationsService.getById("nope")).rejects.toMatchObject({ status: 404 });
  });

  it("update mirrors name and city into the auth organization", async () => {
    const updated = await organizationsService.update("org-1", {
      name: "Vila Oana Renamed SRL",
      city: "Sibiu",
    });

    expect(updated).toMatchObject({ id: "sysorg-1", name: "Vila Oana Renamed SRL" });
    expect(getOrganization("org-1")).toMatchObject({
      name: "Vila Oana Renamed SRL",
      city: "Sibiu",
    });
    // Still resolvable after the rename.
    await expect(organizationsService.getLimitsSource("org-1")).resolves.toMatchObject({
      id: "sysorg-1",
    });
  });

  it("save keeps the auth organization linked after a rename", async () => {
    const current = await organizationsService.getById("org-1");
    await organizationsService.save({ ...current, name: "Vila Oana Saved SRL" }, false);

    expect(getOrganization("org-1")?.name).toBe("Vila Oana Saved SRL");
    await expect(organizationsService.getLimitsSource("org-1")).resolves.toMatchObject({
      id: "sysorg-1",
    });
  });
});

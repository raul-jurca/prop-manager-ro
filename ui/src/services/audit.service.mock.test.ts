import { describe, expect, it, vi } from "vitest";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { auditService } = await import("@/services/audit.service");

describe("auditService (mock mode)", () => {
  it("returns the 20 demo rows newest first on one page", async () => {
    const page = await auditService.list();
    expect(page.meta).toEqual({ total: 20, page: 1, limit: 20 });
    expect(page.data[0].id).toBe("log-1");
    const times = page.data.map((e) => Date.parse(e.created_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("paginates", async () => {
    const second = await auditService.list({ page: 2, limit: 8 });
    expect(second.data.map((e) => e.id)).toEqual([
      "log-9",
      "log-10",
      "log-11",
      "log-12",
      "log-13",
      "log-14",
      "log-15",
      "log-16",
    ]);
    expect((await auditService.list({ page: 3, limit: 8 })).data).toHaveLength(4);
  });

  it("filters by role, SYSTEM = rows without an actor", async () => {
    const system = await auditService.list({ role: "SYSTEM" });
    expect(system.data.map((e) => e.id)).toEqual(["log-7", "log-17"]);
    expect(system.data.every((e) => e.actor === null)).toBe(true);

    const agents = await auditService.list({ role: "AGENT" });
    expect(agents.meta.total).toBe(5);
  });

  it("filters by action and organization", async () => {
    expect((await auditService.list({ action: "listing.approve" })).meta.total).toBe(3);
    expect((await auditService.list({ organizationId: "sysorg-1" })).meta.total).toBe(20);
    expect((await auditService.list({ organizationId: "sysorg-2" })).meta.total).toBe(0);
  });

  it("filters by a date range with an inclusive end day", async () => {
    const page = await auditService.list({
      from: new Date(2025, 4, 13),
      to: new Date(2025, 4, 13),
    });
    expect(page.data.map((e) => e.id)).toEqual(["log-12", "log-13", "log-14", "log-15", "log-16"]);
  });

  it("getById returns a row and rejects an unknown id", async () => {
    await expect(auditService.getById("log-3")).resolves.toMatchObject({
      action: "property.create",
    });
    await expect(auditService.getById("nope")).rejects.toThrow();
  });
});

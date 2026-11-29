import { describe, expect, it, vi } from "vitest";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { reportsService } = await import("@/services/reports.service");

describe("reportsService (mock mode)", () => {
  it("returns one point per day of the range, both ends included", async () => {
    const report = await reportsService.getRevenue("org-1", {
      from: "2026-06-01",
      to: "2026-11-29",
    });
    expect(report.series).toHaveLength(182);
    expect(report.series[0].date).toBe("2026-06-01");
    expect(report.series.at(-1)?.date).toBe("2026-11-29");
    expect(report.total).toBe(report.series.reduce((s, p) => s + p.value, 0));
  });

  it("gives a day the same value whatever range contains it", async () => {
    const wide = await reportsService.getRevenue("org-1", { from: "2026-06-01", to: "2026-11-29" });
    const month = await reportsService.getRevenue("org-1", {
      from: "2026-11-01",
      to: "2026-11-29",
    });
    expect(wide.series.slice(-29)).toEqual(month.series);

    const occupancy = await reportsService.getOccupancy("org-1", {
      from: "2026-11-01",
      to: "2026-11-29",
    });
    expect(occupancy.series).toHaveLength(29);
    expect(occupancy.series.every((p) => p.value >= 0 && p.value <= 100)).toBe(true);
  });
});

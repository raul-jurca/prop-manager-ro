import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { listings, properties } from "@/data/mockData";
import type { DateRange, OccupancyReport, RevenueReport } from "@/types/report.types";

function reportQuery(orgId: string, range: DateRange): string {
  const qs = new URLSearchParams({ organizationId: orgId, from: range.from, to: range.to });
  return qs.toString();
}

function seriesFor(days: number, base: number): Array<{ date: string; value: number }> {
  const out: Array<{ date: string; value: number }> = [];
  const now = Date.now();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now - i * 86_400_000).toISOString().slice(0, 10);
    // Deterministic pseudo-random
    const v = Math.round(base * (0.6 + 0.4 * Math.abs(Math.sin(i + base))));
    out.push({ date: d, value: v });
  }
  return out;
}

export const reportsService = {
  async getRevenue(orgId: string, range: DateRange): Promise<RevenueReport> {
    if (USE_MOCKS) {
      await delay(250);
      const propIds = new Set(
        properties.filter((p) => p.organization_id === orgId).map((p) => p.id),
      );
      const liveCount = listings.filter(
        (l) => propIds.has(l.property_id) && l.status === "LIVE",
      ).length;
      const base = Math.max(800, liveCount * 1200);
      const series = seriesFor(30, base);
      return {
        total: series.reduce((s, p) => s + p.value, 0),
        currency: "RON",
        series,
      };
    }
    return apiClient.get<RevenueReport>(`/reports/revenue?${reportQuery(orgId, range)}`);
  },

  async getOccupancy(orgId: string, range: DateRange): Promise<OccupancyReport> {
    if (USE_MOCKS) {
      await delay(250);
      const propCount = properties.filter((p) => p.organization_id === orgId).length;
      const base = 60 + Math.min(30, propCount * 3);
      const series = seriesFor(30, base);
      const avg = series.reduce((s, p) => s + p.value, 0) / Math.max(1, series.length);
      return { averagePct: Math.round(avg), series };
    }
    return apiClient.get<OccupancyReport>(`/reports/occupancy?${reportQuery(orgId, range)}`);
  },
};

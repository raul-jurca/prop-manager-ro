import { useQuery } from "@tanstack/react-query";
import { reportsService } from "@/services/reports.service";
import type { DateRange } from "@/types/report.types";

export const reportKeys = {
  all: ["reports"] as const,
  revenue: (orgId: string, range: DateRange) => ["reports", "revenue", orgId, range] as const,
  occupancy: (orgId: string, range: DateRange) => ["reports", "occupancy", orgId, range] as const,
};

export function useRevenueReport(orgId: string, range: DateRange) {
  return useQuery({
    queryKey: reportKeys.revenue(orgId, range),
    queryFn: () => reportsService.getRevenue(orgId, range),
    enabled: !!orgId,
    staleTime: 5 * 60 * 1000,
  });
}

export function useOccupancyReport(orgId: string, range: DateRange) {
  return useQuery({
    queryKey: reportKeys.occupancy(orgId, range),
    queryFn: () => reportsService.getOccupancy(orgId, range),
    enabled: !!orgId,
    staleTime: 5 * 60 * 1000,
  });
}

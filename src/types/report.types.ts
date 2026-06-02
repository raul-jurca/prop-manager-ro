export interface DateRange {
  from: string; // ISO
  to: string; // ISO
}

export interface RevenueReport {
  total: number;
  currency: string;
  series: Array<{ date: string; value: number }>;
}

export interface OccupancyReport {
  averagePct: number;
  series: Array<{ date: string; value: number }>;
}

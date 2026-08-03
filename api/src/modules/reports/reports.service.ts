import { Injectable } from "@nestjs/common";
import { Role } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { ReportQueryDto } from "./dto/report-query.dto";
import { ReportsRepository } from "./reports.repository";
import {
  ReportSeriesPoint,
  computeOccupancySeries,
  computeRevenueSeries,
  enumerateDays,
  resolveDateRange,
} from "./reports.util";

export interface RevenueReport {
  total: number;
  currency: string;
  series: ReportSeriesPoint[];
}

export interface OccupancyReport {
  averagePct: number;
  series: ReportSeriesPoint[];
}

@Injectable()
export class ReportsService {
  constructor(private readonly reportsRepository: ReportsRepository) {}

  async getRevenue(user: AccessTokenPayload, query: ReportQueryDto): Promise<RevenueReport> {
    const { from, to } = resolveDateRange(query.from, query.to);
    const ownerId = user.role === Role.OWNER ? user.sub : undefined;

    const bookings = await this.reportsRepository.findBookingsOverlappingRange({
      from,
      to,
      ownerId,
    });

    const days = enumerateDays(from, to);
    const series = computeRevenueSeries(bookings, days);
    const total = series.reduce((sum, point) => sum + point.value, 0);

    return { total, currency: "RON", series };
  }

  async getOccupancy(user: AccessTokenPayload, query: ReportQueryDto): Promise<OccupancyReport> {
    const { from, to } = resolveDateRange(query.from, query.to);
    const ownerId = user.role === Role.OWNER ? user.sub : undefined;

    const [bookings, availableProperties] = await Promise.all([
      this.reportsRepository.findBookingsOverlappingRange({ from, to, ownerId }),
      this.reportsRepository.countProperties(ownerId),
    ]);

    const days = enumerateDays(from, to);
    const series = computeOccupancySeries(bookings, days, availableProperties);
    const averagePct = series.length
      ? Math.round(series.reduce((sum, point) => sum + point.value, 0) / series.length)
      : 0;

    return { averagePct, series };
  }
}

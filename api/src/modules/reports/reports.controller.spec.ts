import { Role } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { ReportsController } from "./reports.controller";
import { OccupancyReport, ReportsService, RevenueReport } from "./reports.service";

function user(): AccessTokenPayload {
  return {
    sub: "user-1",
    email: "a@b.ro",
    role: Role.ORG_ADMIN,
    organization_id: "org-1",
    sid: "sess-1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

describe("ReportsController", () => {
  const getRevenue = jest.fn();
  const getOccupancy = jest.fn();
  const service = { getRevenue, getOccupancy } as unknown as ReportsService;
  let controller: ReportsController;

  beforeEach(() => {
    getRevenue.mockReset();
    getOccupancy.mockReset();
    controller = new ReportsController(service);
  });

  it("delegates GET /reports/revenue to the service with the caller and query", async () => {
    const report: RevenueReport = { total: 100, currency: "RON", series: [] };
    getRevenue.mockResolvedValue(report);
    const caller = user();
    const query = { from: "2026-07-01", to: "2026-07-02" };

    const result = await controller.getRevenue(caller, "org-1", query);

    expect(getRevenue).toHaveBeenCalledWith(caller, query);
    expect(result).toBe(report);
  });

  it("delegates GET /reports/occupancy to the service with the caller and query", async () => {
    const report: OccupancyReport = { averagePct: 42, series: [] };
    getOccupancy.mockResolvedValue(report);
    const caller = user();
    const query = { from: "2026-07-01", to: "2026-07-02" };

    const result = await controller.getOccupancy(caller, "org-1", query);

    expect(getOccupancy).toHaveBeenCalledWith(caller, query);
    expect(result).toBe(report);
  });
});

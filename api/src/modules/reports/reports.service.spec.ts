import { Role } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { ReportsRepository } from "./reports.repository";
import { ReportsService } from "./reports.service";

function user(role: Role, sub = "user-1"): AccessTokenPayload {
  return {
    sub,
    email: "a@b.ro",
    role,
    organization_id: role === Role.SYSTEM_ADMINISTRATOR ? null : "org-1",
    sid: "sess-1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

describe("ReportsService", () => {
  const findBookingsOverlappingRange = jest.fn();
  const countProperties = jest.fn();
  const repository = {
    findBookingsOverlappingRange,
    countProperties,
  } as unknown as ReportsRepository;

  let service: ReportsService;

  beforeEach(() => {
    findBookingsOverlappingRange.mockReset();
    countProperties.mockReset();
    service = new ReportsService(repository);
  });

  it("builds a zero-filled revenue report for ORG_ADMIN across the whole org (no owner filter)", async () => {
    findBookingsOverlappingRange.mockResolvedValue([
      {
        propertyId: "p1",
        checkIn: new Date("2026-07-01T00:00:00.000Z"),
        checkOut: new Date("2026-07-02T00:00:00.000Z"),
        totalAmount: 500,
      },
    ]);

    const report = await service.getRevenue(user(Role.ORG_ADMIN), {
      from: "2026-07-01",
      to: "2026-07-02",
    });

    expect(findBookingsOverlappingRange).toHaveBeenCalledWith({
      from: new Date("2026-07-01T00:00:00.000Z"),
      to: new Date("2026-07-02T00:00:00.000Z"),
      ownerId: undefined,
    });
    expect(report).toEqual({
      total: 500,
      currency: "RON",
      series: [
        { date: "2026-07-01", value: 500 },
        { date: "2026-07-02", value: 0 },
      ],
    });
  });

  it("scopes the booking query to the caller's own properties for OWNER", async () => {
    findBookingsOverlappingRange.mockResolvedValue([]);

    await service.getRevenue(user(Role.OWNER, "owner-42"), {
      from: "2026-07-01",
      to: "2026-07-01",
    });

    expect(findBookingsOverlappingRange).toHaveBeenCalledWith({
      from: new Date("2026-07-01T00:00:00.000Z"),
      to: new Date("2026-07-01T00:00:00.000Z"),
      ownerId: "owner-42",
    });
  });

  it("builds an occupancy report averaging the daily series", async () => {
    findBookingsOverlappingRange.mockResolvedValue([
      {
        propertyId: "p1",
        checkIn: new Date("2026-07-01T00:00:00.000Z"),
        checkOut: new Date("2026-07-03T00:00:00.000Z"),
        totalAmount: 0,
      },
    ]);
    countProperties.mockResolvedValue(2);

    const report = await service.getOccupancy(user(Role.ORG_ADMIN), {
      from: "2026-07-01",
      to: "2026-07-02",
    });

    expect(countProperties).toHaveBeenCalledWith(undefined);
    expect(report).toEqual({
      averagePct: 50,
      series: [
        { date: "2026-07-01", value: 50 },
        { date: "2026-07-02", value: 50 },
      ],
    });
  });

  it("passes the caller's id as ownerId to countProperties for OWNER", async () => {
    findBookingsOverlappingRange.mockResolvedValue([]);
    countProperties.mockResolvedValue(0);

    const report = await service.getOccupancy(user(Role.OWNER, "owner-42"), {
      from: "2026-07-01",
      to: "2026-07-01",
    });

    expect(countProperties).toHaveBeenCalledWith("owner-42");
    expect(report).toEqual({ averagePct: 0, series: [{ date: "2026-07-01", value: 0 }] });
  });
});

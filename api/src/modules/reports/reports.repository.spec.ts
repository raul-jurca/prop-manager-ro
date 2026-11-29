import { PrismaService } from "../../prisma/prisma.service";
import { ReportsRepository } from "./reports.repository";

describe("ReportsRepository", () => {
  const bookingFindMany = jest.fn();
  const propertyCount = jest.fn();
  const prisma = {
    tenant: {
      booking: { findMany: bookingFindMany },
      property: { count: propertyCount },
    },
  } as unknown as PrismaService;

  let repository: ReportsRepository;

  beforeEach(() => {
    bookingFindMany.mockReset();
    propertyCount.mockReset();
    repository = new ReportsRepository(prisma);
  });

  it("queries CONFIRMED bookings overlapping the range without an owner filter", async () => {
    bookingFindMany.mockResolvedValue([
      {
        property_id: "p1",
        checkIn: new Date("2026-07-01T00:00:00.000Z"),
        checkOut: new Date("2026-07-03T00:00:00.000Z"),
        totalAmount: 900,
      },
    ]);
    const from = new Date("2026-07-01T00:00:00.000Z");
    const to = new Date("2026-07-05T00:00:00.000Z");

    const result = await repository.findBookingsOverlappingRange({ from, to });

    expect(bookingFindMany).toHaveBeenCalledWith({
      where: {
        status: "CONFIRMED",
        checkIn: { lt: new Date("2026-07-06T00:00:00.000Z") },
        checkOut: { gt: from },
      },
      select: { property_id: true, checkIn: true, checkOut: true, totalAmount: true },
    });
    expect(result).toEqual([
      {
        propertyId: "p1",
        checkIn: new Date("2026-07-01T00:00:00.000Z"),
        checkOut: new Date("2026-07-03T00:00:00.000Z"),
        totalAmount: 900,
      },
    ]);
  });

  it("adds a property.owner_id filter when ownerId is supplied", async () => {
    bookingFindMany.mockResolvedValue([]);
    const from = new Date("2026-07-01T00:00:00.000Z");
    const to = new Date("2026-07-05T00:00:00.000Z");

    await repository.findBookingsOverlappingRange({ from, to, ownerId: "owner-1" });

    expect(bookingFindMany).toHaveBeenCalledWith({
      where: {
        status: "CONFIRMED",
        checkIn: { lt: new Date("2026-07-06T00:00:00.000Z") },
        checkOut: { gt: from },
        property: { owner_id: "owner-1" },
      },
      select: { property_id: true, checkIn: true, checkOut: true, totalAmount: true },
    });
  });

  it("counts properties scoped to an owner when provided", async () => {
    propertyCount.mockResolvedValue(4);
    const count = await repository.countProperties("owner-1");
    expect(propertyCount).toHaveBeenCalledWith({ where: { owner_id: "owner-1" } });
    expect(count).toBe(4);
  });

  it("counts all properties in tenant scope when no owner is provided", async () => {
    propertyCount.mockResolvedValue(10);
    const count = await repository.countProperties();
    expect(propertyCount).toHaveBeenCalledWith({ where: {} });
    expect(count).toBe(10);
  });
});

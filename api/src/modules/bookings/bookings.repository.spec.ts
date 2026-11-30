import { PrismaService } from "../../prisma/prisma.service";
import { BookingsRepository, bookingWhere } from "./bookings.repository";

const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const WITH_PROPERTY = { property: { select: { name: true } } };

describe("bookingWhere", () => {
  it("is empty without filters", () => {
    expect(bookingWhere({})).toEqual({});
  });

  it("builds the overlap, status, property, listing and owner filters", () => {
    expect(
      bookingWhere({
        from: day("2026-07-01"),
        to: day("2026-07-31"),
        status: "CONFIRMED",
        propertyId: "p1",
        listingId: "l1",
        ownerId: "o1",
      }),
    ).toEqual({
      property_id: "p1",
      listing_id: "l1",
      status: "CONFIRMED",
      property: { owner_id: "o1" },
      checkIn: { lt: day("2026-08-01") },
      checkOut: { gt: day("2026-07-01") },
    });
  });
});

describe("BookingsRepository", () => {
  const findMany = jest.fn();
  const count = jest.fn();
  const findFirst = jest.fn();
  const updateMany = jest.fn();
  const blockFindMany = jest.fn();
  const tx = {
    $queryRaw: jest.fn(),
    booking: {
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      findFirstOrThrow: jest.fn(),
    },
  };
  const base = { findFirst: jest.fn(), updateMany: jest.fn() };
  const prisma = {
    tenant: {
      booking: { findMany, count, findFirst, updateMany },
      listingCalendarBlock: { findMany: blockFindMany },
    },
    booking: base,
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  } as unknown as PrismaService;
  let repo: BookingsRepository;

  beforeEach(() => {
    jest.clearAllMocks();
    repo = new BookingsRepository(prisma);
  });

  it("pages ordered by check-in then creation and counts with the same where", async () => {
    findMany.mockResolvedValue([]);
    count.mockResolvedValue(7);

    const result = await repo.findPage({ status: "CANCELLED" }, 20, 10);

    expect(findMany).toHaveBeenCalledWith({
      where: { status: "CANCELLED" },
      include: WITH_PROPERTY,
      orderBy: [{ checkIn: "asc" }, { created_at: "asc" }],
      skip: 20,
      take: 10,
    });
    expect(count).toHaveBeenCalledWith({ where: { status: "CANCELLED" } });
    expect(result).toEqual([[], 7]);
  });

  it("scopes findById to the owner when given", async () => {
    findFirst.mockResolvedValue(null);
    await repo.findById("b1", "o1");
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: "b1", property: { owner_id: "o1" } },
      include: WITH_PROPERTY,
    });
  });

  it("reads CONFIRMED bookings and blocks overlapping the range with an inclusive block end", async () => {
    findMany.mockResolvedValue([]);
    blockFindMany.mockResolvedValue([]);
    const from = day("2026-07-01");
    const to = day("2026-07-31");

    await repo.findCalendar({ from, to, propertyId: "p1", ownerId: "o1" });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          property_id: "p1",
          status: "CONFIRMED",
          property: { owner_id: "o1" },
          checkIn: { lt: day("2026-08-01") },
          checkOut: { gt: from },
        },
      }),
    );
    expect(blockFindMany).toHaveBeenCalledWith({
      where: {
        startDate: { lte: to },
        endDate: { gte: from },
        listing: { property_id: "p1", property: { owner_id: "o1" } },
      },
      include: { listing: { select: { title: true, property_id: true } } },
      orderBy: { startDate: "asc" },
    });
  });

  const stay = { propertyId: "p1", checkIn: day("2026-07-01"), checkOut: day("2026-07-04") };
  const overlapWhere = {
    organization_id: "org1",
    property_id: "p1",
    status: "CONFIRMED",
    checkIn: { lt: stay.checkOut },
    checkOut: { gt: stay.checkIn },
  };

  it("createChecked locks the property, then reports an overlapping CONFIRMED stay", async () => {
    tx.$queryRaw.mockResolvedValue([{ id: "p1" }]);
    tx.booking.findFirst.mockResolvedValue({ id: "other" });

    const result = await repo.createChecked("org1", stay, { guestName: "A", totalAmount: 1 });

    expect(tx.$queryRaw).toHaveBeenCalled();
    const sql = (tx.$queryRaw.mock.calls[0] as [TemplateStringsArray])[0].join("?");
    expect(sql).toContain("FOR UPDATE");
    expect(tx.booking.findFirst).toHaveBeenCalledWith({
      where: overlapWhere,
      select: { id: true },
      orderBy: { checkIn: "asc" },
    });
    expect(tx.booking.create).not.toHaveBeenCalled();
    expect(result).toEqual({ kind: "overlap", conflictingBookingId: "other" });
  });

  it("createChecked creates in the tenant when free", async () => {
    tx.$queryRaw.mockResolvedValue([{ id: "p1" }]);
    tx.booking.findFirst.mockResolvedValue(null);
    tx.booking.create.mockResolvedValue({ id: "b1" });

    const result = await repo.createChecked("org1", stay, { guestName: "A", totalAmount: 1 });

    expect(tx.booking.create).toHaveBeenCalledWith({
      data: {
        guestName: "A",
        totalAmount: 1,
        organization_id: "org1",
        property_id: "p1",
        checkIn: stay.checkIn,
        checkOut: stay.checkOut,
      },
      include: WITH_PROPERTY,
    });
    expect(result).toEqual({ kind: "ok", booking: { id: "b1" } });
  });

  it("createChecked reports a property missing from the tenant", async () => {
    tx.$queryRaw.mockResolvedValue([]);
    expect(await repo.createChecked("org1", stay, { guestName: "A", totalAmount: 1 })).toEqual({
      kind: "not_found",
    });
  });

  const current = { checkIn: stay.checkIn, checkOut: stay.checkOut, status: "CONFIRMED" };

  it("updateChecked re-reads after the lock, merges the moved day and excludes itself", async () => {
    tx.$queryRaw.mockResolvedValue([{ id: "p1" }]);
    tx.booking.findFirst
      .mockResolvedValueOnce({ ...current, checkOut: new Date("2026-07-03T00:00:00.000Z") })
      .mockResolvedValueOnce(null);
    tx.booking.updateMany.mockResolvedValue({ count: 1 });
    tx.booking.findFirstOrThrow.mockResolvedValue({ id: "b1" });

    const result = await repo.updateChecked(
      "org1",
      "b1",
      "p1",
      { checkOut: stay.checkOut },
      { guestName: "B" },
    );

    expect(tx.booking.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: "b1", organization_id: "org1" },
      select: { checkIn: true, checkOut: true, status: true },
    });
    expect(tx.booking.findFirst).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { ...overlapWhere, id: { not: "b1" } } }),
    );
    expect(tx.booking.updateMany).toHaveBeenCalledWith({
      where: { id: "b1", organization_id: "org1", status: "CONFIRMED" },
      data: { guestName: "B", checkIn: stay.checkIn, checkOut: stay.checkOut },
    });
    expect(result).toEqual({ kind: "ok", booking: { id: "b1" } });
  });

  it("updateChecked skips the overlap check and keeps the stored days when they do not move", async () => {
    tx.$queryRaw.mockResolvedValue([{ id: "p1" }]);
    tx.booking.findFirst.mockResolvedValueOnce(current);
    tx.booking.updateMany.mockResolvedValue({ count: 1 });
    tx.booking.findFirstOrThrow.mockResolvedValue({ id: "b1" });

    await repo.updateChecked("org1", "b1", "p1", { checkIn: stay.checkIn }, { guestName: "B" });

    expect(tx.booking.findFirst).toHaveBeenCalledTimes(1);
    expect(tx.booking.updateMany).toHaveBeenCalledWith({
      where: { id: "b1", organization_id: "org1", status: "CONFIRMED" },
      data: { guestName: "B" },
    });
  });

  it("updateChecked reports cancelled, invalid and concurrently-cancelled bookings", async () => {
    tx.$queryRaw.mockResolvedValue([{ id: "p1" }]);

    tx.booking.findFirst.mockResolvedValueOnce({ ...current, status: "CANCELLED" });
    expect(await repo.updateChecked("org1", "b1", "p1", {}, {})).toEqual({ kind: "cancelled" });

    tx.booking.findFirst.mockResolvedValueOnce(current);
    expect(await repo.updateChecked("org1", "b1", "p1", { checkOut: stay.checkIn }, {})).toEqual({
      kind: "invalid_stay",
      message: "checkOut must be after checkIn",
    });

    tx.booking.findFirst.mockResolvedValueOnce(current);
    tx.booking.updateMany.mockResolvedValue({ count: 0 });
    expect(await repo.updateChecked("org1", "b1", "p1", {}, { guestName: "B" })).toEqual({
      kind: "cancelled",
    });
    expect(tx.booking.updateMany).toHaveBeenCalledTimes(1);
  });

  it("findByExternalRef reads on the base client with an explicit organization", async () => {
    base.findFirst.mockResolvedValue({ id: "b1", property_id: "p1" });

    expect(await repo.findByExternalRef("org1", "Airbnb", "R-1")).toEqual({
      id: "b1",
      property_id: "p1",
    });
    expect(base.findFirst).toHaveBeenCalledWith({
      where: { organization_id: "org1", source: "Airbnb", externalRef: "R-1" },
      select: { id: true, property_id: true },
    });
  });

  it("cancel flips only a CONFIRMED booking of that organization on the base client, then reads it back", async () => {
    const at = new Date("2026-07-01T10:00:00.000Z");
    base.updateMany.mockResolvedValue({ count: 1 });
    base.findFirst.mockResolvedValue({ id: "b1", status: "CANCELLED" });

    expect(await repo.cancel("org1", "b1", "why", at)).toEqual({
      id: "b1",
      status: "CANCELLED",
    });
    expect(base.updateMany).toHaveBeenCalledWith({
      where: { id: "b1", organization_id: "org1", status: "CONFIRMED" },
      data: { status: "CANCELLED", cancelledAt: at, cancelReason: "why" },
    });
    expect(base.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "b1", organization_id: "org1" } }),
    );
    expect(updateMany).not.toHaveBeenCalled(); // never the tenant client
  });

  it("cancel returns null when nothing was CONFIRMED", async () => {
    base.updateMany.mockResolvedValue({ count: 0 });

    expect(await repo.cancel("org1", "b1", null, new Date())).toBeNull();
    expect(base.findFirst).not.toHaveBeenCalled();
  });
});

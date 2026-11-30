import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma, Role } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { RealtimeService } from "../realtime/realtime.service";
import { BookingWithProperty } from "./booking.mapper";
import { BookingsRepository } from "./bookings.repository";
import { BookingsService } from "./bookings.service";
import { BookingsQueryDto } from "./dto/bookings-query.dto";
import { plainToInstance } from "class-transformer";

const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

function user(role: Role, sub = "u1"): AccessTokenPayload {
  return {
    sub,
    email: "a@b.ro",
    role,
    organization_id: "org1",
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

function row(overrides: Partial<BookingWithProperty> = {}): BookingWithProperty {
  return {
    id: "b1",
    organization_id: "org1",
    property_id: "p1",
    listing_id: null,
    guestName: "Ana",
    guestEmail: null,
    checkIn: day("2026-07-01"),
    checkOut: day("2026-07-04"),
    totalAmount: 900,
    currency: "RON",
    source: null,
    externalRef: null,
    status: "CONFIRMED",
    cancelledAt: null,
    cancelReason: null,
    created_at: day("2026-06-01"),
    updated_at: day("2026-06-01"),
    property: { name: "Apt" },
    ...overrides,
  };
}

function refTaken(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "test",
    meta: { target: ["organization_id", "source", "externalRef"] },
  });
}

const channelInput = {
  organizationId: "org1",
  propertyId: "p1",
  listingId: "l1",
  source: "Airbnb" as const,
  externalRef: "R-1",
  guestName: "Ana",
  guestEmail: null,
  checkIn: "2026-07-01",
  checkOut: "2026-07-04",
  totalAmount: 900,
  currency: "RON",
};

const createDto = {
  propertyId: "p1",
  guestName: "Ana",
  checkIn: "2026-07-01",
  checkOut: "2026-07-04",
  totalAmount: 900,
};

describe("BookingsService", () => {
  const repo = {
    findPage: jest.fn(),
    findById: jest.fn(),
    findCalendar: jest.fn(),
    findProperty: jest.fn(),
    findListing: jest.fn(),
    createChecked: jest.fn(),
    updateChecked: jest.fn(),
    cancel: jest.fn(),
    findByExternalRef: jest.fn(),
  };
  const emitBookingChanged = jest.fn();
  let service: BookingsService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new BookingsService(
      repo as unknown as BookingsRepository,
      { emitBookingChanged } as unknown as RealtimeService,
    );
  });

  describe("reads", () => {
    it("lists with the OWNER scope, filters and pagination meta", async () => {
      repo.findPage.mockResolvedValue([[row()], 11]);
      const query = plainToInstance(BookingsQueryDto, {
        propertyId: "p1",
        status: "CONFIRMED",
        from: "2026-07-01",
        to: "2026-07-31",
        page: "2",
        limit: "5",
      });

      const page = await service.list(user(Role.OWNER, "owner-1"), query);

      expect(repo.findPage).toHaveBeenCalledWith(
        {
          ownerId: "owner-1",
          propertyId: "p1",
          listingId: undefined,
          status: "CONFIRMED",
          from: day("2026-07-01"),
          to: day("2026-07-31"),
        },
        5,
        5,
      );
      expect(page.meta).toEqual({ total: 11, page: 2, limit: 5 });
      expect(page.data[0]).toMatchObject({ id: "b1", check_in: "2026-07-01", nights: 3 });
    });

    it("does not scope staff reads and rejects from > to", async () => {
      repo.findPage.mockResolvedValue([[], 0]);
      await service.list(user(Role.AGENT), plainToInstance(BookingsQueryDto, {}));
      expect(repo.findPage).toHaveBeenCalledWith(
        expect.objectContaining({ ownerId: undefined }),
        0,
        20,
      );
      await expect(
        service.list(
          user(Role.ORG_ADMIN),
          plainToInstance(BookingsQueryDto, { from: "2026-07-02", to: "2026-07-01" }),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("get applies the OWNER scope and 404s when not visible", async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.get(user(Role.OWNER, "owner-1"), "b1")).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.findById).toHaveBeenCalledWith("b1", "owner-1");
    });

    it("calendar validates the range and maps bookings and blocks", async () => {
      repo.findCalendar.mockResolvedValue({ bookings: [row()], blocks: [] });

      const result = await service.calendar(user(Role.OWNER, "owner-1"), {
        from: "2026-07-01",
        to: "2026-07-31",
        propertyId: "p1",
      });

      expect(repo.findCalendar).toHaveBeenCalledWith({
        from: day("2026-07-01"),
        to: day("2026-07-31"),
        propertyId: "p1",
        ownerId: "owner-1",
      });
      expect(result.bookings).toHaveLength(1);
      await expect(
        service.calendar(user(Role.ORG_ADMIN), { from: "2025-01-01", to: "2026-07-31" }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe("create", () => {
    it("404s for a property outside the tenant", async () => {
      repo.findProperty.mockResolvedValue(null);
      await expect(service.create("org1", createDto)).rejects.toThrow(NotFoundException);
      expect(repo.createChecked).not.toHaveBeenCalled();
    });

    it("400s when the listing is not on the property", async () => {
      repo.findProperty.mockResolvedValue({ id: "p1" });
      repo.findListing.mockResolvedValue({ id: "l1", property_id: "p2" });
      await expect(service.create("org1", { ...createDto, listingId: "l1" })).rejects.toThrow(
        BadRequestException,
      );
    });

    it("409 BOOKING_OVERLAP carries the conflicting id and emits nothing", async () => {
      repo.findProperty.mockResolvedValue({ id: "p1" });
      repo.createChecked.mockResolvedValue({ kind: "overlap", conflictingBookingId: "b9" });

      const error = await service.create("org1", createDto).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({
        code: "BOOKING_OVERLAP",
        conflictingBookingId: "b9",
      });
      expect(emitBookingChanged).not.toHaveBeenCalled();
    });

    it("creates with defaults and emits booking:changed", async () => {
      repo.findProperty.mockResolvedValue({ id: "p1" });
      repo.createChecked.mockResolvedValue({ kind: "ok", booking: row() });

      const result = await service.create("org1", createDto);

      expect(repo.createChecked).toHaveBeenCalledWith(
        "org1",
        { propertyId: "p1", checkIn: day("2026-07-01"), checkOut: day("2026-07-04") },
        {
          listing_id: null,
          guestName: "Ana",
          guestEmail: null,
          totalAmount: 900,
          currency: "RON",
          source: null,
          externalRef: null,
        },
      );
      expect(result.id).toBe("b1");
      expect(emitBookingChanged).toHaveBeenCalledWith("org1", {
        bookingId: "b1",
        propertyId: "p1",
        action: "created",
      });
    });
  });

  describe("update", () => {
    it("409s for a cancelled booking without writing", async () => {
      repo.findById.mockResolvedValue(row({ status: "CANCELLED" }));
      await expect(service.update("org1", "b1", { guestName: "B" })).rejects.toThrow(
        ConflictException,
      );
      expect(repo.updateChecked).not.toHaveBeenCalled();
    });

    it("passes only the sent days and fields; the merge happens in the locked write", async () => {
      repo.findById.mockResolvedValue(row());
      repo.updateChecked.mockResolvedValue({ kind: "ok", booking: row() });

      await service.update("org1", "b1", { checkOut: "2026-07-06", guestEmail: null });

      expect(repo.updateChecked).toHaveBeenCalledWith(
        "org1",
        "b1",
        "p1",
        { checkIn: undefined, checkOut: day("2026-07-06") },
        { guestEmail: null },
      );
      expect(emitBookingChanged).toHaveBeenCalledWith(
        "org1",
        expect.objectContaining({ action: "updated" }),
      );
    });

    it("maps an invalid merged stay to 400", async () => {
      repo.findById.mockResolvedValue(row());
      repo.updateChecked.mockResolvedValue({
        kind: "invalid_stay",
        message: "checkOut must be after checkIn",
      });
      await expect(service.update("org1", "b1", { checkOut: "2026-06-30" })).rejects.toThrow(
        BadRequestException,
      );
      expect(emitBookingChanged).not.toHaveBeenCalled();
    });

    it("maps overlap and a concurrent cancel to 409", async () => {
      repo.findById.mockResolvedValue(row());
      repo.updateChecked.mockResolvedValueOnce({ kind: "overlap", conflictingBookingId: "b2" });
      await expect(service.update("org1", "b1", {})).rejects.toThrow(ConflictException);
      repo.updateChecked.mockResolvedValueOnce({ kind: "cancelled" });
      await expect(service.update("org1", "b1", {})).rejects.toThrow(ConflictException);
      expect(emitBookingChanged).not.toHaveBeenCalled();
    });

    it("404s for an unknown booking", async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.update("org1", "nope", {})).rejects.toThrow(NotFoundException);
    });
  });

  describe("cancel", () => {
    it("records the reason and emits cancelled", async () => {
      const cancelled = row({ status: "CANCELLED", cancelledAt: day("2026-06-10") });
      repo.cancel.mockResolvedValue(cancelled);

      const result = await service.cancel("org1", "b1", { reason: "Guest request" });

      expect(repo.cancel).toHaveBeenCalledWith("org1", "b1", "Guest request", expect.any(Date));
      expect(result.status).toBe("CANCELLED");
      expect(emitBookingChanged).toHaveBeenCalledWith("org1", {
        bookingId: "b1",
        propertyId: "p1",
        action: "cancelled",
      });
    });

    it("409s when already cancelled and 404s when missing", async () => {
      repo.cancel.mockResolvedValue(null);
      repo.findById.mockResolvedValueOnce(row({ status: "CANCELLED" }));
      await expect(service.cancel("org1", "b1", {})).rejects.toThrow(ConflictException);
      repo.findById.mockResolvedValueOnce(null);
      await expect(service.cancel("org1", "b1", {})).rejects.toThrow(NotFoundException);
      expect(emitBookingChanged).not.toHaveBeenCalled();
    });
  });

  describe("external ref uniqueness", () => {
    it("create maps the (source, externalRef) unique violation to 409 BOOKING_EXTERNAL_REF_TAKEN", async () => {
      repo.findProperty.mockResolvedValue({ id: "p1" });
      repo.createChecked.mockRejectedValue(refTaken());

      await expect(
        service.create("org1", { ...createDto, source: "Airbnb", externalRef: "R-1" }),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: "BOOKING_EXTERNAL_REF_TAKEN" },
      });
    });

    it("update maps it too, and rethrows any other error", async () => {
      repo.findById.mockResolvedValue(row());
      repo.updateChecked.mockRejectedValueOnce(refTaken());
      await expect(service.update("org1", "b1", { externalRef: "R-1" })).rejects.toMatchObject({
        response: { code: "BOOKING_EXTERNAL_REF_TAKEN" },
      });

      const boom = new Error("db down");
      repo.updateChecked.mockRejectedValueOnce(boom);
      await expect(service.update("org1", "b1", { guestName: "B" })).rejects.toBe(boom);
    });
  });

  describe("importFromChannel", () => {
    it("creates a new booking with the channel fields and emits created", async () => {
      repo.findByExternalRef.mockResolvedValue(null);
      repo.createChecked.mockResolvedValue({
        kind: "ok",
        booking: row({ source: "Airbnb", externalRef: "R-1", listing_id: "l1" }),
      });

      const result = await service.importFromChannel(channelInput);

      expect(result).toMatchObject({
        result: "created",
        booking: { id: "b1", external_ref: "R-1" },
      });
      expect(repo.createChecked).toHaveBeenCalledWith(
        "org1",
        { propertyId: "p1", checkIn: day("2026-07-01"), checkOut: day("2026-07-04") },
        {
          guestName: "Ana",
          guestEmail: null,
          totalAmount: 900,
          currency: "RON",
          listing_id: "l1",
          source: "Airbnb",
          externalRef: "R-1",
        },
      );
      expect(emitBookingChanged).toHaveBeenCalledWith("org1", {
        bookingId: "b1",
        propertyId: "p1",
        action: "created",
      });
    });

    it("updates an existing CONFIRMED booking with the new stay and emits updated", async () => {
      repo.findByExternalRef.mockResolvedValue({
        id: "b1",
        property_id: "p1",
      });
      repo.updateChecked.mockResolvedValue({ kind: "ok", booking: row() });

      expect(
        await service.importFromChannel({ ...channelInput, checkOut: "2026-07-06" }),
      ).toMatchObject({ result: "updated" });
      expect(repo.updateChecked).toHaveBeenCalledWith(
        "org1",
        "b1",
        "p1",
        { checkIn: day("2026-07-01"), checkOut: day("2026-07-06") },
        expect.objectContaining({ listing_id: "l1", totalAmount: 900 }),
      );
      expect(repo.createChecked).not.toHaveBeenCalled();
      expect(emitBookingChanged).toHaveBeenCalledWith(
        "org1",
        expect.objectContaining({ action: "updated" }),
      );
    });

    it("keeps the listing of a booking stored on another property", async () => {
      repo.findByExternalRef.mockResolvedValue({
        id: "b1",
        property_id: "p9",
      });
      repo.updateChecked.mockResolvedValue({ kind: "ok", booking: row() });

      await service.importFromChannel(channelInput);
      expect(repo.updateChecked.mock.calls[0][4]).not.toHaveProperty("listing_id");
    });

    it("ignores a cancelled booking (updateChecked reports it)", async () => {
      repo.findByExternalRef.mockResolvedValue({ id: "b1", property_id: "p1" });
      repo.updateChecked.mockResolvedValue({ kind: "cancelled" });

      expect(await service.importFromChannel(channelInput)).toEqual({
        result: "ignored",
        message: "Booking cancelled",
      });
      expect(emitBookingChanged).not.toHaveBeenCalled();
    });

    it("reports an overlap without emitting", async () => {
      repo.findByExternalRef.mockResolvedValue(null);
      repo.createChecked.mockResolvedValue({ kind: "overlap", conflictingBookingId: "b7" });

      expect(await service.importFromChannel(channelInput)).toEqual({
        result: "overlap",
        conflictingBookingId: "b7",
        message: "Imported booking R-1 overlaps booking b7",
      });
      expect(emitBookingChanged).not.toHaveBeenCalled();
    });

    it("reports a reversed or empty stay as invalid before any write", async () => {
      expect(await service.importFromChannel({ ...channelInput, checkOut: "2026-07-01" })).toEqual({
        result: "invalid",
        message: "checkOut must be after checkIn",
      });
      expect(repo.findByExternalRef).not.toHaveBeenCalled();
    });

    it("maps the other checked-write outcomes", async () => {
      repo.findByExternalRef.mockResolvedValue({
        id: "b1",
        property_id: "p1",
      });
      repo.updateChecked.mockResolvedValueOnce({ kind: "invalid_stay", message: "too long" });
      expect(await service.importFromChannel(channelInput)).toEqual({
        result: "invalid",
        message: "too long",
      });
      repo.updateChecked.mockResolvedValueOnce({ kind: "cancelled" });
      expect(await service.importFromChannel(channelInput)).toMatchObject({ result: "ignored" });
      repo.updateChecked.mockResolvedValueOnce({ kind: "not_found" });
      expect(await service.importFromChannel(channelInput)).toEqual({
        result: "ignored",
        message: "Booking not found",
      });

      repo.findByExternalRef.mockResolvedValue(null);
      repo.createChecked.mockResolvedValueOnce({ kind: "not_found" });
      expect(await service.importFromChannel(channelInput)).toEqual({
        result: "ignored",
        message: "Property not found",
      });
    });

    it("falls back to an update when a concurrent event created the booking first", async () => {
      repo.findByExternalRef
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: "b1", property_id: "p1" });
      repo.createChecked.mockRejectedValue(refTaken());
      repo.updateChecked.mockResolvedValue({ kind: "ok", booking: row() });

      expect(await service.importFromChannel(channelInput)).toMatchObject({ result: "updated" });
    });

    it("updates instead when the overlap is the same reservation created concurrently", async () => {
      repo.findByExternalRef
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: "b1", property_id: "p1" });
      repo.createChecked.mockResolvedValue({ kind: "overlap", conflictingBookingId: "b1" });
      repo.updateChecked.mockResolvedValue({ kind: "ok", booking: row() });

      expect(await service.importFromChannel(channelInput)).toMatchObject({ result: "updated" });
      expect(repo.updateChecked).toHaveBeenCalledWith(
        "org1",
        "b1",
        "p1",
        expect.anything(),
        expect.anything(),
      );
    });

    it("rethrows unexpected errors", async () => {
      const boom = new Error("db down");
      repo.findByExternalRef.mockResolvedValue(null);
      repo.createChecked.mockRejectedValue(boom);

      await expect(service.importFromChannel(channelInput)).rejects.toBe(boom);
    });
  });

  describe("cancelFromChannel", () => {
    const input = { organizationId: "org1", source: "Airbnb" as const, externalRef: "R-1" };

    it("cancels the booking with the channel's reason and emits cancelled", async () => {
      repo.findByExternalRef.mockResolvedValue({
        id: "b1",
        property_id: "p1",
      });
      repo.cancel.mockResolvedValue(row({ status: "CANCELLED" }));

      expect(await service.cancelFromChannel({ ...input, reason: "guest" })).toMatchObject({
        result: "cancelled",
        booking: { status: "CANCELLED" },
      });
      expect(repo.cancel).toHaveBeenCalledWith("org1", "b1", "guest", expect.any(Date));
      expect(emitBookingChanged).toHaveBeenCalledWith(
        "org1",
        expect.objectContaining({ action: "cancelled" }),
      );
    });

    it("defaults the reason to the platform", async () => {
      repo.findByExternalRef.mockResolvedValue({
        id: "b1",
        property_id: "p1",
      });
      repo.cancel.mockResolvedValue(row({ status: "CANCELLED" }));

      await service.cancelFromChannel({ ...input, reason: null });
      expect(repo.cancel).toHaveBeenCalledWith(
        "org1",
        "b1",
        "Cancelled on Airbnb",
        expect.any(Date),
      );
    });

    it("ignores an unknown or already cancelled booking", async () => {
      repo.findByExternalRef.mockResolvedValueOnce(null);
      expect(await service.cancelFromChannel({ ...input, reason: null })).toEqual({
        result: "ignored",
        message: "Unknown booking",
      });

      repo.findByExternalRef.mockResolvedValueOnce({
        id: "b1",
        property_id: "p1",
      });
      repo.cancel.mockResolvedValueOnce(null);
      expect(await service.cancelFromChannel({ ...input, reason: null })).toEqual({
        result: "ignored",
        message: "Booking already cancelled",
      });
      expect(emitBookingChanged).not.toHaveBeenCalled();
    });
  });
});

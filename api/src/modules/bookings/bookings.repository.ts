import { Injectable } from "@nestjs/common";
import { BookingStatus, OtaPlatform, Prisma } from "@prisma/client";
import { addDays } from "../../common/utils/date-only";
import { stayError } from "./bookings.util";
import { lockTenantProperty } from "../../prisma/lock-tenant-property";
import { PrismaService } from "../../prisma/prisma.service";
import { BookingWithProperty, CalendarBlockWithListing } from "./booking.mapper";

/** List / calendar filters. `ownerId` narrows to that OWNER's properties. */
export interface BookingFilter {
  ownerId?: string;
  propertyId?: string;
  listingId?: string;
  /** Stays overlapping [from, to] (UTC midnight days, `to` inclusive). */
  from?: Date;
  to?: Date;
  status?: BookingStatus;
}

export interface Stay {
  propertyId: string;
  checkIn: Date;
  checkOut: Date;
}

/** Outcome of a create / update that must not overlap another CONFIRMED stay. */
export type CheckedWrite =
  | { kind: "ok"; booking: BookingWithProperty }
  | { kind: "overlap"; conflictingBookingId: string }
  | { kind: "cancelled" }
  | { kind: "not_found" }
  | { kind: "invalid_stay"; message: string };

/** New check-in / check-out sent by a PATCH; a missing side keeps the stored day. */
export interface StayChange {
  checkIn?: Date;
  checkOut?: Date;
}

const WITH_PROPERTY = { property: { select: { name: true } } } as const;

/** Where clause shared by the list and calendar reads (tenant filter added by the client). */
export function bookingWhere(filter: BookingFilter): Prisma.BookingWhereInput {
  const where: Prisma.BookingWhereInput = {};
  if (filter.propertyId) where.property_id = filter.propertyId;
  if (filter.listingId) where.listing_id = filter.listingId;
  if (filter.status) where.status = filter.status;
  if (filter.ownerId) where.property = { owner_id: filter.ownerId };
  if (filter.to) where.checkIn = { lt: addDays(filter.to, 1) };
  if (filter.from) where.checkOut = { gt: filter.from };
  return where;
}

/**
 * All Prisma access for bookings. Reads go through the tenant client; the checked writes run in
 * one `$transaction` on the base client (the tenant extension does not reach `tx`), so they pass
 * `organization_id` explicitly and first lock the property row `FOR UPDATE` — two concurrent
 * writes for the same property serialise and the overlap check cannot race.
 */
@Injectable()
export class BookingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPage(
    filter: BookingFilter,
    skip: number,
    take: number,
  ): Promise<[BookingWithProperty[], number]> {
    const where = bookingWhere(filter);
    return Promise.all([
      this.prisma.tenant.booking.findMany({
        where,
        include: WITH_PROPERTY,
        orderBy: [{ checkIn: "asc" }, { created_at: "asc" }],
        skip,
        take,
      }),
      this.prisma.tenant.booking.count({ where }),
    ]);
  }

  findById(id: string, ownerId?: string): Promise<BookingWithProperty | null> {
    return this.prisma.tenant.booking.findFirst({
      where: { id, ...(ownerId ? { property: { owner_id: ownerId } } : {}) },
      include: WITH_PROPERTY,
    });
  }

  /** CONFIRMED bookings and listing calendar blocks overlapping [from, to] (both inclusive). */
  async findCalendar(
    filter: Required<Pick<BookingFilter, "from" | "to">> &
      Pick<BookingFilter, "ownerId" | "propertyId">,
  ): Promise<{ bookings: BookingWithProperty[]; blocks: CalendarBlockWithListing[] }> {
    const listingWhere: Prisma.ListingWhereInput = {};
    if (filter.propertyId) listingWhere.property_id = filter.propertyId;
    if (filter.ownerId) listingWhere.property = { owner_id: filter.ownerId };

    const [bookings, blocks] = await Promise.all([
      this.prisma.tenant.booking.findMany({
        where: bookingWhere({ ...filter, status: BookingStatus.CONFIRMED }),
        include: WITH_PROPERTY,
        orderBy: [{ checkIn: "asc" }, { created_at: "asc" }],
      }),
      this.prisma.tenant.listingCalendarBlock.findMany({
        where: {
          startDate: { lte: filter.to },
          endDate: { gte: filter.from },
          listing: listingWhere,
        },
        include: { listing: { select: { title: true, property_id: true } } },
        orderBy: { startDate: "asc" },
      }),
    ]);
    return { bookings, blocks };
  }

  findProperty(id: string): Promise<{ id: string } | null> {
    return this.prisma.tenant.property.findFirst({ where: { id }, select: { id: true } });
  }

  findListing(id: string): Promise<{ id: string; property_id: string } | null> {
    return this.prisma.tenant.listing.findFirst({
      where: { id },
      select: { id: true, property_id: true },
    });
  }

  /** Creates the booking unless it overlaps another CONFIRMED stay of the property. */
  createChecked(
    organizationId: string,
    stay: Stay,
    data: Omit<
      Prisma.BookingUncheckedCreateInput,
      "organization_id" | "property_id" | "checkIn" | "checkOut"
    >,
  ): Promise<CheckedWrite> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockTenantProperty(tx, organizationId, stay.propertyId))) {
        return { kind: "not_found" };
      }
      const conflictingBookingId = await this.findOverlap(tx, organizationId, stay);
      if (conflictingBookingId) return { kind: "overlap", conflictingBookingId };
      const booking = await tx.booking.create({
        data: {
          ...data,
          organization_id: organizationId,
          property_id: stay.propertyId,
          checkIn: stay.checkIn,
          checkOut: stay.checkOut,
        },
        include: WITH_PROPERTY,
      });
      return { kind: "ok", booking };
    });
  }

  /**
   * Updates a CONFIRMED booking of `propertyId` (a booking never changes property). After the
   * property lock it re-reads the booking, merges `change` onto the stored stay and re-checks
   * overlap only when the dates actually move — so a stale read cannot undo a concurrent date
   * change, and editing other fields never fails on a pre-existing overlap.
   */
  updateChecked(
    organizationId: string,
    id: string,
    propertyId: string,
    change: StayChange,
    data: Omit<Prisma.BookingUncheckedUpdateManyInput, "checkIn" | "checkOut">,
  ): Promise<CheckedWrite> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockTenantProperty(tx, organizationId, propertyId))) {
        return { kind: "not_found" };
      }
      const current = await tx.booking.findFirst({
        where: { id, organization_id: organizationId },
        select: { checkIn: true, checkOut: true, status: true },
      });
      if (!current) return { kind: "not_found" };
      if (current.status !== BookingStatus.CONFIRMED) return { kind: "cancelled" };

      const stay: Stay = {
        propertyId,
        checkIn: change.checkIn ?? current.checkIn,
        checkOut: change.checkOut ?? current.checkOut,
      };
      const datesMoved =
        stay.checkIn.getTime() !== current.checkIn.getTime() ||
        stay.checkOut.getTime() !== current.checkOut.getTime();
      if (datesMoved) {
        const message = stayError(stay.checkIn, stay.checkOut);
        if (message) return { kind: "invalid_stay", message };
        const conflictingBookingId = await this.findOverlap(tx, organizationId, stay, id);
        if (conflictingBookingId) return { kind: "overlap", conflictingBookingId };
      }

      // Still guarded on CONFIRMED: a cancel does not take the property lock.
      const { count } = await tx.booking.updateMany({
        where: { id, organization_id: organizationId, status: BookingStatus.CONFIRMED },
        data: datesMoved ? { ...data, checkIn: stay.checkIn, checkOut: stay.checkOut } : data,
      });
      if (count === 0) return { kind: "cancelled" };
      const booking = await tx.booking.findFirstOrThrow({
        where: { id, organization_id: organizationId },
        include: WITH_PROPERTY,
      });
      return { kind: "ok", booking };
    });
  }

  /**
   * Channel import / webhook path (no tenant context): the booking a channel knows as
   * `externalRef`, by the unique `(organization_id, source, externalRef)`. Base client + explicit org.
   */
  findByExternalRef(
    organizationId: string,
    source: OtaPlatform,
    externalRef: string,
  ): Promise<{ id: string; property_id: string } | null> {
    return this.prisma.booking.findFirst({
      where: { organization_id: organizationId, source, externalRef },
      select: { id: true, property_id: true },
    });
  }

  /**
   * Cancels a CONFIRMED booking of the organization; null when it is not (or no longer)
   * CONFIRMED there. Base client + explicit org like the checked writes, so the HTTP route and
   * the OTA webhook (no tenant context) share it.
   */
  async cancel(
    organizationId: string,
    id: string,
    reason: string | null,
    cancelledAt: Date,
  ): Promise<BookingWithProperty | null> {
    const { count } = await this.prisma.booking.updateMany({
      where: { id, organization_id: organizationId, status: BookingStatus.CONFIRMED },
      data: { status: BookingStatus.CANCELLED, cancelledAt, cancelReason: reason },
    });
    if (count === 0) return null;
    return this.prisma.booking.findFirst({
      where: { id, organization_id: organizationId },
      include: WITH_PROPERTY,
    });
  }

  /** Id of the earliest other CONFIRMED stay of the property overlapping `stay`, if any. */
  private async findOverlap(
    tx: Prisma.TransactionClient,
    organizationId: string,
    stay: Stay,
    excludeId?: string,
  ): Promise<string | null> {
    const conflict = await tx.booking.findFirst({
      where: {
        organization_id: organizationId,
        property_id: stay.propertyId,
        status: BookingStatus.CONFIRMED,
        checkIn: { lt: stay.checkOut },
        checkOut: { gt: stay.checkIn },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
      orderBy: { checkIn: "asc" },
    });
    return conflict?.id ?? null;
  }
}

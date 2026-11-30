import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { OtaPlatform, Prisma, Role } from "@prisma/client";
import { assertDateRange, parseDateOnly, parseDateParam } from "../../common/utils/date-only";
import { AccessTokenPayload } from "../auth/auth.types";
import { isUniqueViolation } from "../../prisma/prisma-errors";
import { BookingChangedPayload, RealtimeService } from "../realtime/realtime.service";
import {
  BookingResponse,
  BookingWithProperty,
  CalendarBlockResponse,
  toBookingResponse,
  toCalendarBlockResponse,
} from "./booking.mapper";
import { BookingsRepository, CheckedWrite } from "./bookings.repository";
import { CALENDAR_MAX_DAYS, assertValidStay, invalidStay, stayError } from "./bookings.util";
import { BookingCalendarQueryDto } from "./dto/booking-calendar-query.dto";
import { BookingsQueryDto } from "./dto/bookings-query.dto";
import { CancelBookingDto } from "./dto/cancel-booking.dto";
import { CreateBookingDto } from "./dto/create-booking.dto";
import { UpdateBookingDto } from "./dto/update-booking.dto";

export interface BookingsPage {
  data: BookingResponse[];
  meta: { total: number; page: number; limit: number };
}

export interface BookingCalendar {
  bookings: BookingResponse[];
  blocks: CalendarBlockResponse[];
}

/** A booking as an OTA channel reports it (webhook import). Dates are "YYYY-MM-DD". */
export interface ChannelBookingInput {
  organizationId: string;
  /** The channel's listing and its property: where a new booking is created. */
  propertyId: string;
  listingId: string;
  source: OtaPlatform;
  externalRef: string;
  guestName: string;
  guestEmail: string | null;
  checkIn: string;
  checkOut: string;
  /** Whole currency units. */
  totalAmount: number;
  currency: string;
}

/** Business outcome of a channel import — never thrown, the webhook records it per event. */
export type ChannelImportResult =
  | { result: "created" | "updated"; booking: BookingResponse }
  | { result: "ignored"; message: string }
  | { result: "overlap"; conflictingBookingId: string; message: string }
  | { result: "invalid"; message: string };

export type ChannelCancelResult =
  { result: "cancelled"; booking: BookingResponse } | { result: "ignored"; message: string };

/** OWNER reads are narrowed to their own properties; every other role sees the whole tenant. */
function ownerScope(user: AccessTokenPayload): string | undefined {
  return user.role === Role.OWNER ? user.sub : undefined;
}

function notFound(): NotFoundException {
  return new NotFoundException({ code: "NOT_FOUND", message: "Booking not found." });
}

function propertyNotFound(): NotFoundException {
  return new NotFoundException({ code: "NOT_FOUND", message: "Property not found." });
}

function cancelledConflict(): ConflictException {
  return new ConflictException({ code: "CONFLICT", message: "The booking is cancelled." });
}

/** A P2002 on `(organization_id, source, externalRef)` → 409 BOOKING_EXTERNAL_REF_TAKEN. */
function mapExternalRefTaken(err: unknown): never {
  if (isUniqueViolation(err, "externalRef")) {
    throw new ConflictException({
      code: "BOOKING_EXTERNAL_REF_TAKEN",
      message: "Another booking from this source already has this external reference.",
    });
  }
  throw err;
}

/**
 * Bookings of the caller's organization (`organization_id` from the JWT, or `?organizationId=`
 * for SYSTEM_ADMINISTRATOR, applied by the tenant client). Stays are date-only (`checkOut`
 * exclusive); a CONFIRMED stay may not overlap another CONFIRMED stay of the same property.
 * Cancelling is a status change, never a delete. Mutations emit `booking:changed` to the org.
 */
@Injectable()
export class BookingsService {
  constructor(
    private readonly repo: BookingsRepository,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async list(user: AccessTokenPayload, query: BookingsQueryDto): Promise<BookingsPage> {
    const from = query.from ? parseDateParam(query.from, "from") : undefined;
    const to = query.to ? parseDateParam(query.to, "to") : undefined;
    if (from && to) {
      // Unbounded span for the paginated list; only the order is checked.
      assertDateRange(from, to, Number.POSITIVE_INFINITY);
    }
    const [rows, total] = await this.repo.findPage(
      {
        ownerId: ownerScope(user),
        propertyId: query.propertyId,
        listingId: query.listingId,
        status: query.status,
        from,
        to,
      },
      query.skip,
      query.limitValue,
    );
    return {
      data: rows.map(toBookingResponse),
      meta: { total, page: query.pageValue, limit: query.limitValue },
    };
  }

  async calendar(
    user: AccessTokenPayload,
    query: BookingCalendarQueryDto,
  ): Promise<BookingCalendar> {
    const from = parseDateParam(query.from, "from");
    const to = parseDateParam(query.to, "to");
    assertDateRange(from, to, CALENDAR_MAX_DAYS);
    const { bookings, blocks } = await this.repo.findCalendar({
      from,
      to,
      propertyId: query.propertyId,
      ownerId: ownerScope(user),
    });
    return {
      bookings: bookings.map(toBookingResponse),
      blocks: blocks.map(toCalendarBlockResponse),
    };
  }

  async get(user: AccessTokenPayload, id: string): Promise<BookingResponse> {
    const booking = await this.repo.findById(id, ownerScope(user));
    if (!booking) {
      throw notFound();
    }
    return toBookingResponse(booking);
  }

  async create(organizationId: string, dto: CreateBookingDto): Promise<BookingResponse> {
    if (!(await this.repo.findProperty(dto.propertyId))) {
      throw propertyNotFound();
    }
    if (dto.listingId) {
      await this.assertListingOnProperty(dto.listingId, dto.propertyId);
    }
    const stay = {
      propertyId: dto.propertyId,
      checkIn: parseDateOnly(dto.checkIn),
      checkOut: parseDateOnly(dto.checkOut),
    };
    assertValidStay(stay.checkIn, stay.checkOut);

    const result = await this.repo
      .createChecked(organizationId, stay, {
        listing_id: dto.listingId ?? null,
        guestName: dto.guestName,
        guestEmail: dto.guestEmail ?? null,
        totalAmount: dto.totalAmount,
        currency: dto.currency ?? "RON",
        source: dto.source ?? null,
        externalRef: dto.externalRef ?? null,
      })
      .catch(mapExternalRefTaken);
    return this.finish(organizationId, result, "created");
  }

  async update(
    organizationId: string,
    id: string,
    dto: UpdateBookingDto,
  ): Promise<BookingResponse> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw notFound();
    }
    if (existing.status === "CANCELLED") {
      throw cancelledConflict();
    }
    if (dto.listingId) {
      await this.assertListingOnProperty(dto.listingId, existing.property_id);
    }

    const data: Prisma.BookingUncheckedUpdateManyInput = {};
    if (dto.listingId !== undefined) data.listing_id = dto.listingId;
    if (dto.guestName !== undefined) data.guestName = dto.guestName;
    if (dto.guestEmail !== undefined) data.guestEmail = dto.guestEmail;
    if (dto.totalAmount !== undefined) data.totalAmount = dto.totalAmount;
    if (dto.currency !== undefined) data.currency = dto.currency;
    if (dto.source !== undefined) data.source = dto.source;
    if (dto.externalRef !== undefined) data.externalRef = dto.externalRef;

    // The partial stay is merged onto the booking inside the locked transaction, not onto
    // `existing`, so a concurrent date change is never overwritten with stale days.
    const result = await this.repo
      .updateChecked(
        organizationId,
        id,
        existing.property_id,
        {
          checkIn: dto.checkIn ? parseDateOnly(dto.checkIn) : undefined,
          checkOut: dto.checkOut ? parseDateOnly(dto.checkOut) : undefined,
        },
        data,
      )
      .catch(mapExternalRefTaken);
    return this.finish(organizationId, result, "updated");
  }

  async cancel(
    organizationId: string,
    id: string,
    dto: CancelBookingDto,
  ): Promise<BookingResponse> {
    const cancelled = await this.repo.cancel(organizationId, id, dto.reason || null, new Date());
    if (!cancelled) {
      // 0 rows: either no such booking in this tenant (404) or it is already cancelled (409).
      throw (await this.repo.findById(id)) ? cancelledConflict() : notFound();
    }
    this.emit(organizationId, cancelled, "cancelled");
    return toBookingResponse(cancelled);
  }

  /**
   * OTA webhook import (no tenant context; `organizationId` comes from the resolved channel).
   * Creates the booking the channel knows as `(source, externalRef)`, or updates it when it
   * exists and is CONFIRMED, through the same overlap-checked writes as the HTTP routes. Never
   * throws for a business outcome (overlap, invalid stay, cancelled booking); emits
   * `booking:changed` on success.
   */
  async importFromChannel(input: ChannelBookingInput): Promise<ChannelImportResult> {
    const { organizationId, source, externalRef } = input;
    const checkIn = parseDateOnly(input.checkIn);
    const checkOut = parseDateOnly(input.checkOut);
    const invalid = stayError(checkIn, checkOut);
    if (invalid) return { result: "invalid", message: invalid };

    const fields = {
      guestName: input.guestName,
      guestEmail: input.guestEmail,
      totalAmount: input.totalAmount,
      currency: input.currency,
    };
    let existing = await this.repo.findByExternalRef(organizationId, source, externalRef);
    if (!existing) {
      const created = await this.repo
        .createChecked(
          organizationId,
          { propertyId: input.propertyId, checkIn, checkOut },
          { ...fields, listing_id: input.listingId, source, externalRef },
        )
        .catch((err: unknown) => {
          if (isUniqueViolation(err, "externalRef")) return null; // created concurrently
          throw err;
        });
      if (created && created.kind !== "overlap") {
        return this.finishImport(organizationId, created, "created", externalRef);
      }
      // A concurrent event for the same reservation may have created it first — a unique
      // violation, or (as its stay usually overlaps ours) an overlap with that very booking.
      // Then update it; a real overlap with another stay stays an overlap.
      existing = await this.repo.findByExternalRef(organizationId, source, externalRef);
      if (!existing) {
        if (created) return this.finishImport(organizationId, created, "created", externalRef);
        throw new Error(`Booking ${externalRef} vanished after a unique violation`);
      }
    }
    // A CANCELLED booking comes back as `cancelled` → ignored (finishImport).
    const updated = await this.repo.updateChecked(
      organizationId,
      existing.id,
      existing.property_id,
      { checkIn, checkOut },
      // A booking never changes property: keep its listing unless it is on the channel's one.
      existing.property_id === input.propertyId
        ? { ...fields, listing_id: input.listingId }
        : fields,
    );
    return this.finishImport(organizationId, updated, "updated", externalRef);
  }

  /** OTA webhook cancel of `(source, externalRef)`; ignored when unknown or already cancelled. */
  async cancelFromChannel(input: {
    organizationId: string;
    source: OtaPlatform;
    externalRef: string;
    reason: string | null;
  }): Promise<ChannelCancelResult> {
    const { organizationId, source, externalRef } = input;
    const existing = await this.repo.findByExternalRef(organizationId, source, externalRef);
    if (!existing) return { result: "ignored", message: "Unknown booking" };
    const cancelled = await this.repo.cancel(
      organizationId,
      existing.id,
      input.reason ?? `Cancelled on ${source}`,
      new Date(),
    );
    if (!cancelled) return { result: "ignored", message: "Booking already cancelled" };
    this.emit(organizationId, cancelled, "cancelled");
    return { result: "cancelled", booking: toBookingResponse(cancelled) };
  }

  private finishImport(
    organizationId: string,
    write: CheckedWrite,
    action: "created" | "updated",
    externalRef: string,
  ): ChannelImportResult {
    switch (write.kind) {
      case "ok":
        this.emit(organizationId, write.booking, action);
        return { result: action, booking: toBookingResponse(write.booking) };
      case "overlap":
        return {
          result: "overlap",
          conflictingBookingId: write.conflictingBookingId,
          message: `Imported booking ${externalRef} overlaps booking ${write.conflictingBookingId}`,
        };
      case "invalid_stay":
        return { result: "invalid", message: write.message };
      case "cancelled":
        return { result: "ignored", message: "Booking cancelled" };
      case "not_found":
        return {
          result: "ignored",
          message: action === "created" ? "Property not found" : "Booking not found",
        };
    }
  }

  private async assertListingOnProperty(listingId: string, propertyId: string): Promise<void> {
    const listing = await this.repo.findListing(listingId);
    if (!listing || listing.property_id !== propertyId) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "The listing does not belong to the booking's property.",
        errors: [{ field: "listingId", message: "must be a listing of the property" }],
      });
    }
  }

  /** Maps a checked write to the response (or its error) and emits `booking:changed`. */
  private finish(
    organizationId: string,
    result: CheckedWrite,
    action: BookingChangedPayload["action"],
  ): BookingResponse {
    switch (result.kind) {
      case "overlap":
        throw new ConflictException({
          code: "BOOKING_OVERLAP",
          message: "The stay overlaps another confirmed booking of this property.",
          conflictingBookingId: result.conflictingBookingId,
        });
      case "cancelled":
        throw cancelledConflict();
      case "invalid_stay":
        throw invalidStay(result.message);
      case "not_found":
        throw action === "created" ? propertyNotFound() : notFound();
      case "ok":
        this.emit(organizationId, result.booking, action);
        return toBookingResponse(result.booking);
    }
  }

  private emit(
    organizationId: string,
    booking: BookingWithProperty,
    action: BookingChangedPayload["action"],
  ): void {
    this.realtime?.emitBookingChanged(organizationId, {
      bookingId: booking.id,
      propertyId: booking.property_id,
      action,
    });
  }
}

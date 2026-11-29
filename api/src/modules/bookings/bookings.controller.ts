import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { OrganizationId } from "../../common/decorators/organization-id.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { BookingResponse } from "./booking.mapper";
import { BookingCalendar, BookingsPage, BookingsService } from "./bookings.service";
import { BookingCalendarQueryDto } from "./dto/booking-calendar-query.dto";
import { BookingsQueryDto } from "./dto/bookings-query.dto";
import { CancelBookingDto } from "./dto/cancel-booking.dto";
import { CreateBookingDto } from "./dto/create-booking.dto";
import { UpdateBookingDto } from "./dto/update-booking.dto";

/** Reads: every org role except DEVELOPER (OWNER narrowed to own properties in the service). */
export const BOOKING_READ_ROLES = [
  Role.SYSTEM_ADMINISTRATOR,
  Role.ORG_ADMIN,
  Role.PUBLISHING_MANAGER,
  Role.AGENT,
  Role.OWNER,
] as const;

export const BOOKING_WRITE_ROLES = [
  Role.SYSTEM_ADMINISTRATOR,
  Role.ORG_ADMIN,
  Role.PUBLISHING_MANAGER,
] as const;

/**
 * `/api/bookings` — every route resolves `@OrganizationId()`, so a SYSTEM_ADMINISTRATOR must
 * pass `?organizationId=` (400 otherwise). Handlers return their own `{ data }` envelope; the
 * AuditInterceptor reads `data.id`. `calendar` is declared before `:id`.
 */
@Controller("bookings")
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  @Roles(...BOOKING_READ_ROLES)
  @CheckAbilities({ action: "read", subject: "Booking" })
  list(
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() _organizationId: string,
    @Query() query: BookingsQueryDto,
  ): Promise<BookingsPage> {
    return this.bookings.list(user, query);
  }

  @Get("calendar")
  @Roles(...BOOKING_READ_ROLES)
  @CheckAbilities({ action: "read", subject: "Booking" })
  async calendar(
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() _organizationId: string,
    @Query() query: BookingCalendarQueryDto,
  ): Promise<{ data: BookingCalendar }> {
    return { data: await this.bookings.calendar(user, query) };
  }

  @Get(":id")
  @Roles(...BOOKING_READ_ROLES)
  @CheckAbilities({ action: "read", subject: "Booking" })
  async get(
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() _organizationId: string,
    @Param("id") id: string,
  ): Promise<{ data: BookingResponse }> {
    return { data: await this.bookings.get(user, id) };
  }

  @Post()
  @Roles(...BOOKING_WRITE_ROLES)
  @CheckAbilities({ action: "create", subject: "Booking" })
  @Audit({ action: "booking.create", entity: "Booking", enveloped: true })
  async create(
    @OrganizationId() organizationId: string,
    @Body() dto: CreateBookingDto,
  ): Promise<{ data: BookingResponse }> {
    return { data: await this.bookings.create(organizationId, dto) };
  }

  @Patch(":id")
  @Roles(...BOOKING_WRITE_ROLES)
  @CheckAbilities({ action: "update", subject: "Booking" })
  @Audit({ action: "booking.update", entity: "Booking", enveloped: true })
  async update(
    @OrganizationId() organizationId: string,
    @Param("id") id: string,
    @Body() dto: UpdateBookingDto,
  ): Promise<{ data: BookingResponse }> {
    return { data: await this.bookings.update(organizationId, id, dto) };
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @Roles(...BOOKING_WRITE_ROLES)
  @CheckAbilities({ action: "update", subject: "Booking" })
  @Audit({ action: "booking.cancel", entity: "Booking", enveloped: true })
  async cancel(
    @OrganizationId() organizationId: string,
    @Param("id") id: string,
    @Body() dto: CancelBookingDto,
  ): Promise<{ data: BookingResponse }> {
    return { data: await this.bookings.cancel(organizationId, id, dto) };
  }
}

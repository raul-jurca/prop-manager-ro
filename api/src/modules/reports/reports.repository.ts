import { Injectable } from "@nestjs/common";
import { addDays } from "../../common/utils/date-only";
import { PrismaService } from "../../prisma/prisma.service";

export interface BookingForReport {
  propertyId: string;
  checkIn: Date;
  checkOut: Date;
  totalAmount: number;
}

export interface BookingRangeQuery {
  from: Date;
  to: Date;
  ownerId?: string;
}

@Injectable()
export class ReportsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * CONFIRMED bookings whose stay overlaps [from, to], optionally narrowed to an owner's
   * properties. Cancelled bookings never count towards revenue or occupancy.
   */
  async findBookingsOverlappingRange(query: BookingRangeQuery): Promise<BookingForReport[]> {
    const { from, to, ownerId } = query;
    const exclusiveEnd = addDays(to, 1);

    const rows = await this.prisma.tenant.booking.findMany({
      where: {
        status: "CONFIRMED",
        checkIn: { lt: exclusiveEnd },
        checkOut: { gt: from },
        ...(ownerId ? { property: { owner_id: ownerId } } : {}),
      },
      select: {
        property_id: true,
        checkIn: true,
        checkOut: true,
        totalAmount: true,
      },
    });

    return rows.map((row) => ({
      propertyId: row.property_id,
      checkIn: row.checkIn,
      checkOut: row.checkOut,
      totalAmount: row.totalAmount,
    }));
  }

  /** Property count in tenant scope, optionally narrowed to an owner. */
  async countProperties(ownerId?: string): Promise<number> {
    return this.prisma.tenant.property.count({
      where: ownerId ? { owner_id: ownerId } : {},
    });
  }
}

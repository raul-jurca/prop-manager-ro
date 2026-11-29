import { Injectable } from "@nestjs/common";
import { Listing, ListingStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

const QUEUE_STATUSES: ListingStatus[] = [
  ListingStatus.READY_FOR_APPROVAL,
  ListingStatus.PENDING_APPROVAL,
];

@Injectable()
export class ApprovalsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findQueue(): Promise<Listing[]> {
    return this.prisma.tenant.listing.findMany({
      where: { status: { in: QUEUE_STATUSES } },
      orderBy: { updated_at: "desc" },
    });
  }
}

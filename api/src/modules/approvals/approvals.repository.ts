import { Injectable } from "@nestjs/common";
import { ListingStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

const QUEUE_STATUSES: ListingStatus[] = [
  ListingStatus.READY_FOR_APPROVAL,
  ListingStatus.PENDING_APPROVAL,
];

const QUEUE_INCLUDE = {
  assignedAgent: { select: { firstName: true, lastName: true } },
  property: { select: { id: true, name: true, city: true, thumbnailUrl: true } },
} satisfies Prisma.ListingInclude;

export type ApprovalQueueRow = Prisma.ListingGetPayload<{ include: typeof QUEUE_INCLUDE }>;

@Injectable()
export class ApprovalsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findQueue(): Promise<ApprovalQueueRow[]> {
    return this.prisma.tenant.listing.findMany({
      where: { status: { in: QUEUE_STATUSES } },
      include: QUEUE_INCLUDE,
      orderBy: { updated_at: "desc" },
    });
  }
}

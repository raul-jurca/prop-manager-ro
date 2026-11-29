import { ApprovalsRepository } from "./approvals.repository";
import { PrismaService } from "../../prisma/prisma.service";

describe("ApprovalsRepository", () => {
  function buildPrisma(findManyResult: unknown[]): PrismaService {
    return {
      tenant: {
        listing: {
          findMany: jest.fn().mockResolvedValue(findManyResult),
        },
      },
    } as unknown as PrismaService;
  }

  it("queries listings in READY_FOR_APPROVAL or PENDING_APPROVAL with agent + property, newest first", async () => {
    const prisma = buildPrisma([{ id: "listing_1" }]);
    const repository = new ApprovalsRepository(prisma);

    const result = await repository.findQueue();

    expect(prisma.tenant.listing.findMany).toHaveBeenCalledWith({
      where: { status: { in: ["READY_FOR_APPROVAL", "PENDING_APPROVAL"] } },
      include: {
        assignedAgent: { select: { firstName: true, lastName: true } },
        property: { select: { id: true, name: true, city: true, thumbnailUrl: true } },
      },
      orderBy: { updated_at: "desc" },
    });
    expect(result).toEqual([{ id: "listing_1" }]);
  });

  it("returns an empty array when nothing is pending", async () => {
    const prisma = buildPrisma([]);
    const repository = new ApprovalsRepository(prisma);

    const result = await repository.findQueue();

    expect(result).toEqual([]);
  });
});

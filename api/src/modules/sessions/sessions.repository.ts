import { Injectable } from "@nestjs/common";
import { Prisma, UserSession } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

const activeSessionInclude = {
  user: { select: { email: true, firstName: true, lastName: true, role: true } },
} satisfies Prisma.UserSessionInclude;

export type ActiveSessionRow = Prisma.UserSessionGetPayload<{
  include: typeof activeSessionInclude;
}>;

@Injectable()
export class SessionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAllActive(): Promise<ActiveSessionRow[]> {
    return this.prisma.userSession.findMany({
      where: { isActive: true, terminatedAt: null },
      include: activeSessionInclude,
      orderBy: { lastActivityAt: "desc" },
    });
  }

  async findOrganizationNames(organizationIds: string[]): Promise<Map<string, string>> {
    if (organizationIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.organization.findMany({
      where: { id: { in: organizationIds } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  findById(sessionId: string): Promise<UserSession | null> {
    return this.prisma.userSession.findUnique({ where: { id: sessionId } });
  }

  async findActiveIdsForUser(userId: string): Promise<string[]> {
    const rows = await this.prisma.userSession.findMany({
      where: { user_id: userId, isActive: true, terminatedAt: null },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }
}

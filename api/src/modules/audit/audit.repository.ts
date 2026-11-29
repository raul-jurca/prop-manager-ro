import { Injectable } from "@nestjs/common";
import { AuditLog, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export interface AuditLogFilter {
  organizationId?: string;
  entity?: string;
  actorId?: string;
  from?: Date;
  to?: Date;
}

/**
 * Pure filter builder. AuditLog is a platform-level model (not in the Prisma tenant
 * extension's TENANT_SCOPED_MODELS set), so organization scoping is applied here
 * explicitly rather than automatically.
 */
export function buildAuditWhere(filter: AuditLogFilter): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};
  if (filter.organizationId) {
    where.organization_id = filter.organizationId;
  }
  if (filter.entity) {
    where.entity = filter.entity;
  }
  if (filter.actorId) {
    where.actor_id = filter.actorId;
  }
  if (filter.from || filter.to) {
    where.created_at = {
      ...(filter.from ? { gte: filter.from } : {}),
      ...(filter.to ? { lte: filter.to } : {}),
    };
  }
  return where;
}

@Injectable()
export class AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  findMany(
    filter: AuditLogFilter,
    pagination: { skip: number; take: number },
  ): Promise<AuditLog[]> {
    return this.prisma.auditLog.findMany({
      where: buildAuditWhere(filter),
      orderBy: { created_at: "desc" },
      skip: pagination.skip,
      take: pagination.take,
    });
  }

  count(filter: AuditLogFilter): Promise<number> {
    return this.prisma.auditLog.count({ where: buildAuditWhere(filter) });
  }

  findById(id: string): Promise<AuditLog | null> {
    return this.prisma.auditLog.findUnique({ where: { id } });
  }
}

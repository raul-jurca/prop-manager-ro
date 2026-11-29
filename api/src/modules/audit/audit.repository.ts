import { Injectable } from "@nestjs/common";
import { AuditLog, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { toPersonName } from "../listings/listing.mapper";

/** `SYSTEM` = rows written without an actor (`actor_id IS NULL`). */
export const AUDIT_SYSTEM_ROLE = "SYSTEM";
export type AuditRoleFilter = Role | typeof AUDIT_SYSTEM_ROLE;

export interface AuditLogFilter {
  organizationId?: string;
  entity?: string;
  actorId?: string;
  action?: string;
  role?: AuditRoleFilter;
  from?: Date;
  to?: Date;
}

/** A raw `AuditLog` row plus who did it and in which organization (both null for system rows). */
export type AuditLogRow = AuditLog & {
  actor: { id: string; name: string; email: string; role: Role } | null;
  organization: { id: string; name: string } | null;
};

const AUDIT_INCLUDE = {
  actor: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
  organization: { select: { id: true, name: true } },
} satisfies Prisma.AuditLogInclude;

type AuditLogWithRelations = Prisma.AuditLogGetPayload<{ include: typeof AUDIT_INCLUDE }>;

function toAuditLogRow(row: AuditLogWithRelations): AuditLogRow {
  const { actor, ...rest } = row;
  return {
    ...rest,
    actor: actor && {
      id: actor.id,
      name: toPersonName(actor),
      email: actor.email,
      role: actor.role,
    },
  };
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
  if (filter.action) {
    where.action = filter.action;
  }
  if (filter.role === AUDIT_SYSTEM_ROLE) {
    // AND keeps an `actorId` filter intact (both together match nothing, as they should).
    where.AND = [{ actor_id: null }];
  } else if (filter.role) {
    where.actor = { role: filter.role };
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

  async findMany(
    filter: AuditLogFilter,
    pagination: { skip: number; take: number },
  ): Promise<AuditLogRow[]> {
    const rows = await this.prisma.auditLog.findMany({
      where: buildAuditWhere(filter),
      include: AUDIT_INCLUDE,
      orderBy: { created_at: "desc" },
      skip: pagination.skip,
      take: pagination.take,
    });
    return rows.map(toAuditLogRow);
  }

  count(filter: AuditLogFilter): Promise<number> {
    return this.prisma.auditLog.count({ where: buildAuditWhere(filter) });
  }

  async findById(id: string): Promise<AuditLogRow | null> {
    const row = await this.prisma.auditLog.findUnique({ where: { id }, include: AUDIT_INCLUDE });
    return row && toAuditLogRow(row);
  }
}

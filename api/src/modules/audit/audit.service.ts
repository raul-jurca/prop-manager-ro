import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AccessTokenPayload } from "../auth/auth.types";
import { AuditLogFilter, AuditLogRow, AuditRepository } from "./audit.repository";
import { AuditQueryDto } from "./dto/audit-query.dto";

export interface AuditLogListResult {
  data: AuditLogRow[];
  meta: { total: number; page: number; limit: number };
}

@Injectable()
export class AuditService {
  constructor(private readonly repository: AuditRepository) {}

  async findAll(user: AccessTokenPayload, query: AuditQueryDto): Promise<AuditLogListResult> {
    const filter: AuditLogFilter = {
      organizationId: this.resolveOrganizationId(user, query.organizationId),
      entity: query.entity,
      actorId: query.actor,
      action: query.action,
      role: query.role,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    };
    const pagination = { skip: query.skip, take: query.limitValue };

    const [data, total] = await Promise.all([
      this.repository.findMany(filter, pagination),
      this.repository.count(filter),
    ]);

    return { data, meta: { total, page: query.pageValue, limit: query.limitValue } };
  }

  async findOne(user: AccessTokenPayload, id: string): Promise<AuditLogRow> {
    const row = await this.repository.findById(id);
    if (!row || !this.canView(user, row.organization_id)) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Audit log entry not found." });
    }
    return row;
  }

  /**
   * SYSTEM_ADMINISTRATOR: sees every org unless `?organizationId=` narrows the query.
   * ORG_ADMIN: always forced to their own org — any `organizationId` they pass is
   * ignored, so an Org Admin can never widen the query to another tenant.
   */
  private resolveOrganizationId(user: AccessTokenPayload, requested?: string): string | undefined {
    if (user.role === "SYSTEM_ADMINISTRATOR") {
      return requested;
    }
    if (!user.organization_id) {
      // Without an org there is nothing to scope to — never fall back to "every org".
      throw new ForbiddenException({ code: "FORBIDDEN", message: "No organization in scope." });
    }
    return user.organization_id;
  }

  private canView(user: AccessTokenPayload, rowOrganizationId: string | null): boolean {
    if (user.role === "SYSTEM_ADMINISTRATOR") {
      return true;
    }
    return user.organization_id !== null && rowOrganizationId === user.organization_id;
  }
}

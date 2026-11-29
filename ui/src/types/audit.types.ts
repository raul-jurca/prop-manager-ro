// Audit log — the wire shape of `/api/audit` (raw `AuditLog` rows + actor + organization, see api/CLAUDE.md §3).
import type { Role } from "@/lib/roles";

/** Role filter value: an actor role, or `SYSTEM` for rows written without an actor. */
export type AuditRoleFilter = Role | "SYSTEM";

export interface AuditActor {
  id: string;
  name: string;
  email: string;
  role: Role;
}

/**
 * One audit row. `before` / `after` are free-form JSON. `summary` and `entityLabel`
 * exist only on demo rows (the API never sends them); read a row through
 * `src/lib/audit-display.ts`.
 */
export interface AuditLogEntry {
  id: string;
  organization_id: string | null;
  actor_id: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  created_at: string;
  updated_at: string;
  actor: AuditActor | null;
  organization: { id: string; name: string } | null;
  summary?: string;
  entityLabel?: string;
}

export interface AuditQuery {
  page?: number;
  limit?: number;
  /** Exact action string, e.g. `listing.approve`. */
  action?: string;
  role?: AuditRoleFilter;
  /** Inclusive start (sent as this instant). */
  from?: Date;
  /** Inclusive end day (sent as the end of that local day). */
  to?: Date;
  /** SYSADMIN only; the API forces ORG_ADMIN to their own organization. */
  organizationId?: string;
}

export interface AuditPage {
  data: AuditLogEntry[];
  meta: { total: number; page: number; limit: number };
}

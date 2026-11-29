import { endOfDay } from "date-fns";
import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { buildMockAuditLog } from "@/data/mock-audit";
import type { AuditLogEntry, AuditPage, AuditQuery } from "@/types/audit.types";

/** The API's default page size, also used by the demo store. */
export const AUDIT_DEFAULT_PAGE_SIZE = 20;

let _mockLog: AuditLogEntry[] | null = null;

/** The demo rows, built on first use (never in real mode). */
function mockLog(): AuditLogEntry[] {
  if (_mockLog === null) _mockLog = buildMockAuditLog();
  return _mockLog;
}

function mockList(query: AuditQuery): AuditPage {
  const page = query.page ?? 1;
  const limit = query.limit ?? AUDIT_DEFAULT_PAGE_SIZE;
  const from = query.from?.getTime();
  const to = query.to ? endOfDay(query.to).getTime() : undefined;
  const filtered = mockLog().filter((e) => {
    const at = Date.parse(e.created_at);
    if (query.action && e.action !== query.action) return false;
    if (query.role && (e.actor?.role ?? "SYSTEM") !== query.role) return false;
    if (query.organizationId && e.organization_id !== query.organizationId) return false;
    if (from !== undefined && at < from) return false;
    if (to !== undefined && at > to) return false;
    return true;
  });
  return {
    data: filtered.slice((page - 1) * limit, page * limit),
    meta: { total: filtered.length, page, limit },
  };
}

function toQueryString(query: AuditQuery): string {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.limit) params.set("limit", String(query.limit));
  if (query.action) params.set("action", query.action);
  if (query.role) params.set("role", query.role);
  if (query.from) params.set("from", query.from.toISOString());
  if (query.to) params.set("to", endOfDay(query.to).toISOString());
  if (query.organizationId) params.set("organizationId", query.organizationId);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export const auditService = {
  /** `GET /audit` — newest first; `to` covers the whole selected day. */
  async list(query: AuditQuery = {}): Promise<AuditPage> {
    if (USE_MOCKS) {
      await delay(250);
      return mockList(query);
    }
    return apiClient.get<AuditPage>(`/audit${toQueryString(query)}`);
  },

  async getById(id: string): Promise<AuditLogEntry> {
    if (USE_MOCKS) {
      await delay(100);
      const row = mockLog().find((e) => e.id === id);
      if (!row) throw new Error("Audit entry not found");
      return row;
    }
    const { data } = await apiClient.get<{ data: AuditLogEntry }>(
      `/audit/${encodeURIComponent(id)}`,
    );
    return data;
  },
};

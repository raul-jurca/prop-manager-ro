import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { auditService } from "@/services/audit.service";
import type { AuditQuery } from "@/types/audit.types";

export const auditKeys = {
  all: ["audit"] as const,
  list: (query: AuditQuery) => ["audit", "list", query] as const,
};

/** One page of `/api/audit`; the previous page stays on screen while the next one loads. */
export function useAuditLog(query: AuditQuery) {
  return useQuery({
    queryKey: auditKeys.list(query),
    queryFn: () => auditService.list(query),
    placeholderData: keepPreviousData,
  });
}

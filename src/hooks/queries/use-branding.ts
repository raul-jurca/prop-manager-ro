import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { brandingService } from "@/services/branding.service";
import type { TenantBranding } from "@/types/tenant-branding.types";

export const brandingKeys = {
  byOrg: (orgId: string) => ["branding", orgId] as const,
};

export function useBranding(orgId: string) {
  return useQuery({
    queryKey: brandingKeys.byOrg(orgId),
    queryFn: () => brandingService.getByOrgId(orgId),
    enabled: !!orgId,
    staleTime: 5 * 60 * 1000,
  });
}

export function useUpdateBranding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orgId, data }: { orgId: string; data: TenantBranding }) =>
      brandingService.update(orgId, data),
    onSuccess: (_d, { orgId }) => {
      qc.invalidateQueries({ queryKey: brandingKeys.byOrg(orgId) });
    },
  });
}

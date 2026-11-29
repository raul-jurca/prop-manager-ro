import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { brandingService } from "@/services/branding.service";
import type { TenantBranding } from "@/types/tenant-branding.types";

export const brandingKeys = {
  byOrg: (orgId: string) => ["branding", "org", orgId] as const,
  bySlug: (slug: string) => ["branding", "slug", slug] as const,
};

const STALE = 5 * 60 * 1000;

export function useBranding(orgId: string) {
  return useQuery({
    queryKey: brandingKeys.byOrg(orgId),
    queryFn: () => brandingService.getByOrgId(orgId),
    enabled: !!orgId,
    staleTime: STALE,
  });
}

/** Public, pre-login branding for a tenant slug (host subdomain). */
export function useBrandingBySlug(slug: string | null | undefined) {
  return useQuery({
    queryKey: brandingKeys.bySlug(slug ?? ""),
    queryFn: () => brandingService.getBySlug(slug ?? ""),
    enabled: !!slug,
    staleTime: STALE,
  });
}

export function useUpdateBranding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orgId, data }: { orgId: string; data: TenantBranding }) =>
      brandingService.update(orgId, data),
    onSuccess: () => {
      // The slug and the org entries of the same tenant both change.
      qc.invalidateQueries({ queryKey: ["branding"] });
      // `SystemOrganization.branding` (the organization drawer's branding tab) changed too.
      qc.invalidateQueries({ queryKey: ["organizations"] });
    },
  });
}

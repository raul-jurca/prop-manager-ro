import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { organizationsService } from "@/services/organizations.service";
import type { CreateOrganizationDto, SystemOrganization } from "@/types/organization.types";

/** Every key starts with `"organizations"`, so invalidating that prefix also refreshes limits. */
export const orgKeys = {
  all: ["organizations"] as const,
  detail: (id: string) => ["organizations", id] as const,
  limits: (id: string) => ["organizations", "limits", id] as const,
};

const STALE = 5 * 60 * 1000;

export function useOrganizations(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: orgKeys.all,
    queryFn: () => organizationsService.getAll(),
    staleTime: STALE,
    enabled: options.enabled ?? true,
  });
}

export function useOrganization(id: string) {
  return useQuery({
    queryKey: orgKeys.detail(id),
    queryFn: () => organizationsService.getById(id),
    enabled: !!id,
    staleTime: STALE,
  });
}

/** The organization behind the user-limit UI (`maxUsers` / `currentUserCount`). */
export function useOrganizationLimitsQuery(orgId: string | undefined) {
  return useQuery({
    queryKey: orgKeys.limits(orgId ?? ""),
    queryFn: () => organizationsService.getLimitsSource(orgId ?? ""),
    enabled: !!orgId,
  });
}

export function useCreateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateOrganizationDto) => organizationsService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orgKeys.all });
      // An organization carries its branding (and the name/slug shown on the login screen).
      qc.invalidateQueries({ queryKey: ["branding"] });
    },
  });
}

export function useUpdateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CreateOrganizationDto> }) =>
      organizationsService.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orgKeys.all });
      // An organization carries its branding (and the name/slug shown on the login screen).
      qc.invalidateQueries({ queryKey: ["branding"] });
    },
  });
}

/** Create (`isNew`) or replace a whole organization (system admin). */
export function useSaveOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ org, isNew }: { org: SystemOrganization; isNew: boolean }) =>
      organizationsService.save(org, isNew),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orgKeys.all });
      // An organization carries its branding (and the name/slug shown on the login screen).
      qc.invalidateQueries({ queryKey: ["branding"] });
    },
  });
}

export function useDeleteOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => organizationsService.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orgKeys.all });
      // An organization carries its branding (and the name/slug shown on the login screen).
      qc.invalidateQueries({ queryKey: ["branding"] });
    },
  });
}

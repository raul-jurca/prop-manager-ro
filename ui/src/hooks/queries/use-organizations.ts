import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { organizationsService } from "@/services/organizations.service";
import type {
  CreateOrganizationDto,
  SystemOrganization,
} from "@/types/organization.types";

export const orgKeys = {
  all: ["organizations"] as const,
  detail: (id: string) => ["organizations", id] as const,
};

const STALE = 5 * 60 * 1000;

export function useOrganizations() {
  return useQuery({
    queryKey: orgKeys.all,
    queryFn: () => organizationsService.getAll(),
    staleTime: STALE,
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

export function useCreateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateOrganizationDto) => organizationsService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orgKeys.all });
    },
  });
}

export function useUpdateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: Partial<CreateOrganizationDto>;
    }) => organizationsService.update(id, data),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: orgKeys.all });
      qc.invalidateQueries({ queryKey: orgKeys.detail(id) });
    },
  });
}

export function useUpsertOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (org: SystemOrganization) => organizationsService.upsert(org),
    onSuccess: (org) => {
      qc.invalidateQueries({ queryKey: orgKeys.all });
      qc.invalidateQueries({ queryKey: orgKeys.detail(org.id) });
    },
  });
}

export function useDeleteOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => organizationsService.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orgKeys.all });
    },
  });
}

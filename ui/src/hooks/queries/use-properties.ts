import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { propertiesService } from "@/services/properties.service";
import type {
  CreatePropertyDto,
  UpdatePropertyDto,
} from "@/types/property.types";

export const propertyKeys = {
  all: (orgId?: string) => ["properties", { orgId: orgId ?? null }] as const,
  detail: (id: string) => ["properties", id] as const,
};

export function useProperties(orgId?: string) {
  return useQuery({
    queryKey: propertyKeys.all(orgId),
    queryFn: () => propertiesService.getAll(orgId),
    staleTime: 5 * 60 * 1000,
  });
}

export function useProperty(id: string) {
  return useQuery({
    queryKey: propertyKeys.detail(id),
    queryFn: () => propertiesService.getById(id),
    enabled: !!id,
  });
}

export function useCreateProperty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreatePropertyDto) => propertiesService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["properties"] });
    },
  });
}

export function useUpdateProperty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdatePropertyDto }) =>
      propertiesService.update(id, data),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      qc.invalidateQueries({ queryKey: propertyKeys.detail(id) });
    },
  });
}

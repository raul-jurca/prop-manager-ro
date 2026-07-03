import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usersService } from "@/services/users.service";
import type { InviteUserDto } from "@/types/user.types";
import type { Role } from "@/lib/roles";

export const userKeys = {
  all: (orgId?: string) => ["users", { orgId: orgId ?? null }] as const,
  detail: (id: string) => ["users", id] as const,
};

export function useUsers(orgId?: string) {
  return useQuery({
    queryKey: userKeys.all(orgId),
    queryFn: () => usersService.getAll(orgId),
    staleTime: 5 * 60 * 1000,
  });
}

export function useUser(id: string) {
  return useQuery({
    queryKey: userKeys.detail(id),
    queryFn: () => usersService.getById(id),
    enabled: !!id,
  });
}

export function useInviteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: InviteUserDto) => usersService.invite(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useUpdateUserRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) =>
      usersService.updateRole(id, role),
    onSuccess: (_d, { id }) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: userKeys.detail(id) });
    },
  });
}

export function useDeactivateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => usersService.deactivate(id),
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: userKeys.detail(id) });
    },
  });
}

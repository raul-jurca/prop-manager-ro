import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { usersService } from "@/services/users.service";
import { userLimitError } from "@/lib/api-errors";
import type { InviteUserDto, UpdateUserDto } from "@/types/user.types";
import type { Role } from "@/lib/roles";

export const userKeys = {
  all: (orgId?: string) => ["users", { orgId: orgId ?? null }] as const,
  detail: (id: string) => ["users", id] as const,
};

/**
 * User mutations: on success the user lists and the organization counters
 * (limits, `totalUsers` / `totalOwners`) are stale; on `USER_LIMIT_REACHED` the
 * cached counter was.
 */
function userMutationCallbacks(qc: QueryClient) {
  return {
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["organizations"] });
    },
    onError: (err: unknown) => {
      if (userLimitError(err)) qc.invalidateQueries({ queryKey: ["organizations"] });
    },
  };
}

export function useUsers(orgId?: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: userKeys.all(orgId),
    queryFn: () => usersService.getAll(orgId),
    staleTime: 5 * 60 * 1000,
    enabled: options.enabled ?? true,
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
    ...userMutationCallbacks(qc),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateUserDto }) =>
      usersService.update(id, data),
    ...userMutationCallbacks(qc),
  });
}

export function useUpdateUserRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) => usersService.updateRole(id, role),
    ...userMutationCallbacks(qc),
  });
}

/** Toggles `ACTIVE ↔ INACTIVE` (reactivating can hit the user limit). */
export function useDeactivateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => usersService.deactivate(id),
    ...userMutationCallbacks(qc),
  });
}

/** Removes a user (revokes an invitation). */
export function useRemoveUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => usersService.remove(id),
    ...userMutationCallbacks(qc),
  });
}

/** Restores a removed user (can hit the user limit). */
export function useRestoreUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => usersService.restore(id),
    ...userMutationCallbacks(qc),
  });
}

export function useResendInvite() {
  return useMutation({
    mutationFn: (id: string) => usersService.resendInvite(id),
  });
}

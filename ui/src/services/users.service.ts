import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { users } from "@/data/mockData";
import type { InviteUserDto, User } from "@/types/user.types";
import type { Role } from "@/lib/roles";

export const usersService = {
  async getAll(orgId?: string): Promise<User[]> {
    if (USE_MOCKS) {
      await delay(200);
      return orgId
        ? users.filter((u) => u.organization_id === orgId)
        : [...users];
    }
    const qs = orgId ? `?organizationId=${encodeURIComponent(orgId)}` : "";
    return apiClient.get<User[]>(`/users${qs}`);
  },

  async getById(id: string): Promise<User> {
    if (USE_MOCKS) {
      await delay(150);
      const found = users.find((u) => u.id === id);
      if (!found) throw new ApiError(404, "User not found");
      return found;
    }
    return apiClient.get<User>(`/users/${id}`);
  },

  async invite(data: InviteUserDto): Promise<User> {
    if (USE_MOCKS) {
      await delay(400);
      const initials = data.name
        .split(/\s+/)
        .map((s) => s[0])
        .filter(Boolean)
        .slice(0, 2)
        .join("")
        .toUpperCase();
      const created: User = {
        id: `user_${Date.now()}`,
        name: data.name,
        email: data.email,
        role: data.role,
        organization_id: data.organization_id,
        avatar_initials: initials || "??",
        status: "ACTIVE",
        last_active: new Date().toISOString().slice(0, 10),
      };
      users.push(created);
      return created;
    }
    return apiClient.post<User>("/users/invite", data);
  },

  async updateRole(id: string, role: Role): Promise<User> {
    if (USE_MOCKS) {
      await delay(250);
      const u = users.find((x) => x.id === id);
      if (!u) throw new ApiError(404, "User not found");
      u.role = role;
      return u;
    }
    return apiClient.patch<User>(`/users/${id}/role`, { role });
  },

  async deactivate(id: string): Promise<User> {
    if (USE_MOCKS) {
      await delay(250);
      const u = users.find((x) => x.id === id);
      if (!u) throw new ApiError(404, "User not found");
      u.status = u.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      return u;
    }
    return apiClient.post<User>(`/users/${id}/toggle-status`, {});
  },
};

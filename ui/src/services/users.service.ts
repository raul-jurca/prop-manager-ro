import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { addUserToMock, removeUserFromMock, updateUserInMock, users } from "@/data/mockData";
import {
  decrementOrgUserCount,
  findSystemOrgForOrgId,
  incrementOrgUserCount,
  mockUserOrgId,
} from "@/data/mock-system-organizations";
import type { InviteUserDto, UpdateUserDto, User } from "@/types/user.types";
import type { Role } from "@/lib/roles";

// ── Mock helpers: mirror the API's user-limit and status rules ───────────────

/** The name fields the API derives from a full name (its `splitName` / `buildInitials`). */
function nameFields(
  fullName: string,
): Pick<User, "name" | "firstName" | "lastName" | "avatar_initials"> {
  const name = fullName.trim();
  const words = name.split(/\s+/).filter(Boolean);
  const initials = words
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return {
    name,
    firstName: words[0] ?? "",
    lastName: words.slice(1).join(" "),
    avatar_initials: initials || "??",
  };
}

let mockInviteSeq = 0;

function findMockUser(id: string): User {
  const found = users.find((u) => u.id === id);
  if (!found) throw new ApiError(404, "User not found");
  return found;
}

/** Throws the API's `403 USER_LIMIT_REACHED` when the user's organization has no free seat. */
function assertSeatAvailable(orgId: string): void {
  const org = findSystemOrgForOrgId(orgId);
  if (!org || org.currentUserCount < org.maxUsers) return;
  throw new ApiError(403, "User limit reached for this organization.", {
    code: "USER_LIMIT_REACHED",
    body: { maxUsers: org.maxUsers, currentCount: org.currentUserCount },
  });
}

function adjustSeats(orgId: string, delta: 1 | -1): void {
  const org = findSystemOrgForOrgId(orgId);
  if (!org) return;
  if (delta > 0) incrementOrgUserCount(org.id);
  else decrementOrgUserCount(org.id);
}

function conflict(message: string): ApiError {
  return new ApiError(409, message, { code: "CONFLICT" });
}

export const usersService = {
  async getAll(orgId?: string): Promise<User[]> {
    if (USE_MOCKS) {
      await delay(200);
      if (orgId) return users.filter((u) => u.organization_id === orgId);
      // The all-users (sysadmin) view lists organizations by their system org id,
      // like the API: report each user's org that way (`org-1` → `sysorg-1`).
      return users.map((u) => ({
        ...u,
        organization_id: findSystemOrgForOrgId(u.organization_id)?.id ?? u.organization_id,
      }));
    }
    const qs = orgId ? `?organizationId=${encodeURIComponent(orgId)}` : "";
    return apiClient.get<User[]>(`/users${qs}`);
  },

  async getById(id: string): Promise<User> {
    if (USE_MOCKS) {
      await delay(150);
      return findMockUser(id);
    }
    return apiClient.get<User>(`/users/${id}`);
  },

  /** Creates an `INVITED` user and takes a seat (403 `USER_LIMIT_REACHED` when full, 409 on a known email). */
  async invite(data: InviteUserDto): Promise<User> {
    if (USE_MOCKS) {
      await delay(400);
      const email = data.email.trim().toLowerCase();
      if (users.some((u) => u.email.toLowerCase() === email)) {
        throw conflict("A user with this email already exists.");
      }
      assertSeatAvailable(data.organization_id);
      const created = addUserToMock({
        ...nameFields(data.name),
        // The sequence keeps ids unique for invites within the same millisecond.
        id: `user_${Date.now()}_${++mockInviteSeq}`,
        email: data.email.trim(),
        role: data.role,
        // A system org id (sysadmin invite) is stored as the mock auth org id, so
        // the user shows up in that org's /org/users list.
        organization_id: mockUserOrgId(data.organization_id),
        status: "INVITED",
        createdAt: new Date().toISOString(),
        lastLoginAt: null,
      });
      adjustSeats(data.organization_id, 1);
      return created;
    }
    return apiClient.post<User>("/users/invite", data);
  },

  /** Profile edit: name, phone, MFA method (`PATCH /users/:id`). */
  async update(id: string, dto: UpdateUserDto): Promise<User> {
    if (USE_MOCKS) {
      await delay(250);
      findMockUser(id);
      if (dto.name !== undefined && !dto.name.trim()) {
        throw new ApiError(400, "name must be longer than or equal to 1 characters");
      }
      const patch: Partial<User> = dto.name !== undefined ? nameFields(dto.name) : {};
      if (dto.phone !== undefined) patch.phone = dto.phone?.trim() || null;
      if (dto.mfaMethod !== undefined) patch.mfaMethod = dto.mfaMethod;
      return updateUserInMock(id, patch) ?? findMockUser(id);
    }
    return apiClient.patch<User>(`/users/${id}`, dto);
  },

  async updateRole(id: string, role: Role): Promise<User> {
    if (USE_MOCKS) {
      await delay(250);
      const u = findMockUser(id);
      u.role = role;
      return u;
    }
    return apiClient.patch<User>(`/users/${id}/role`, { role });
  },

  /**
   * Toggles `ACTIVE ↔ INACTIVE`. Deactivating frees a seat; reactivating takes
   * one (403 `USER_LIMIT_REACHED` when the organization is full).
   */
  async deactivate(id: string): Promise<User> {
    if (USE_MOCKS) {
      await delay(250);
      const u = findMockUser(id);
      if (u.status === "INACTIVE") {
        assertSeatAvailable(u.organization_id);
        u.status = "ACTIVE";
        adjustSeats(u.organization_id, 1);
      } else if (u.status === "ACTIVE" || u.status === undefined) {
        u.status = "INACTIVE";
        adjustSeats(u.organization_id, -1);
      } else {
        throw conflict("Only active or inactive users can have their status toggled.");
      }
      return u;
    }
    return apiClient.post<User>(`/users/${id}/toggle-status`, {});
  },

  /**
   * Removes a user. The API soft-deletes (`REMOVED`); the demo store deletes a
   * revoked `INVITED` row and marks anyone else `REMOVED`. Only an `ACTIVE` or
   * `INVITED` user frees a seat (an `INACTIVE` one already did).
   */
  async remove(id: string): Promise<User> {
    if (USE_MOCKS) {
      await delay(250);
      const u = findMockUser(id);
      if (u.status === "REMOVED") throw conflict("User is already removed.");
      const heldSeat = u.status !== "INACTIVE";
      const result =
        u.status === "INVITED"
          ? (removeUserFromMock(id) ?? u)
          : (updateUserInMock(id, { status: "REMOVED" }) ?? u);
      if (heldSeat) adjustSeats(u.organization_id, -1);
      return result;
    }
    return apiClient.delete<User>(`/users/${id}`);
  },

  /** `REMOVED → ACTIVE` (409 otherwise); takes a seat (403 `USER_LIMIT_REACHED` when full). */
  async restore(id: string): Promise<User> {
    if (USE_MOCKS) {
      await delay(250);
      const u = findMockUser(id);
      if (u.status !== "REMOVED") throw conflict("Only removed users can be restored.");
      assertSeatAvailable(u.organization_id);
      const restored = updateUserInMock(id, { status: "ACTIVE" }) ?? u;
      adjustSeats(u.organization_id, 1);
      return restored;
    }
    return apiClient.post<User>(`/users/${id}/restore`, {});
  },

  /** Re-sends the invitation email (`INVITED` users only, 409 otherwise). */
  async resendInvite(id: string): Promise<{ ok: true }> {
    if (USE_MOCKS) {
      await delay(300);
      const u = findMockUser(id);
      if (u.status !== "INVITED") throw conflict("Only invited users can be re-invited.");
      return { ok: true };
    }
    return apiClient.post<{ ok: true }>(`/users/${id}/resend-invite`, {});
  },
};

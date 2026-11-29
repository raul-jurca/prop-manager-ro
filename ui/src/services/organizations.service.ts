import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { toOrganizationPayload } from "@/lib/organization-payload";
import { organizations as authOrganizations } from "@/data/mockData";
import {
  deleteSystemOrganization,
  findSystemOrgForOrgId,
  getSystemOrganizations,
  upsertSystemOrganization,
} from "@/data/mock-system-organizations";
import type { CreateOrganizationDto, SystemOrganization } from "@/types/organization.types";

/** Mock: the system org behind an id (`sysorg-1`, or the auth org id `org-1`), else 404. */
function findMockOrg(id: string): SystemOrganization {
  const org = findSystemOrgForOrgId(id);
  if (!org) throw new ApiError(404, "Organization not found");
  return org;
}

/** Mock: keep the lightweight auth `Organization` (shell, /auth/me) in step with a rename. */
function mirrorAuthOrganization(previousName: string, next: SystemOrganization): void {
  const authOrg = authOrganizations.find((o) => o.name === previousName);
  if (!authOrg) return;
  authOrg.name = next.name;
  authOrg.city = next.city;
}

/** Mock: store a system org; a rename also reaches the auth org (which is linked by name). */
function upsertMockOrg(org: SystemOrganization): SystemOrganization {
  const previous = getSystemOrganizations().find((o) => o.id === org.id);
  upsertSystemOrganization(org);
  if (previous) mirrorAuthOrganization(previous.name, org);
  return org;
}

export const organizationsService = {
  async getAll(): Promise<SystemOrganization[]> {
    if (USE_MOCKS) {
      await delay(200);
      return [...getSystemOrganizations()];
    }
    return apiClient.get<SystemOrganization[]>("/organizations");
  },

  async getById(id: string): Promise<SystemOrganization> {
    if (USE_MOCKS) {
      await delay(150);
      return findMockOrg(id);
    }
    return apiClient.get<SystemOrganization>(`/organizations/${id}`);
  },

  /** The organization whose `maxUsers` / `currentUserCount` drive the user-limit UI. */
  async getLimitsSource(orgId: string): Promise<SystemOrganization> {
    return organizationsService.getById(orgId);
  },

  async create(data: CreateOrganizationDto): Promise<SystemOrganization> {
    if (USE_MOCKS) {
      await delay(400);
      const created: SystemOrganization = {
        ...data,
        id: `sysorg_${Date.now()}`,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      upsertSystemOrganization(created);
      return created;
    }
    return apiClient.post<SystemOrganization>("/organizations", data);
  },

  async update(id: string, data: Partial<CreateOrganizationDto>): Promise<SystemOrganization> {
    if (USE_MOCKS) {
      await delay(300);
      const current = findMockOrg(id);
      return upsertMockOrg({ ...current, ...data });
    }
    return apiClient.patch<SystemOrganization>(`/organizations/${id}`, data);
  },

  /**
   * Create (`POST /organizations`) or replace (`PUT /organizations/:id`) a whole
   * organization, sending only the fields the API accepts.
   */
  async save(org: SystemOrganization, isNew: boolean): Promise<SystemOrganization> {
    if (USE_MOCKS) {
      await delay(300);
      return upsertMockOrg(org);
    }
    const payload = toOrganizationPayload(org);
    return isNew
      ? apiClient.post<SystemOrganization>("/organizations", payload)
      : apiClient.put<SystemOrganization>(`/organizations/${org.id}`, payload);
  },

  /** @deprecated Sends the whole object (400 on the real API) — use `save`. Removed in task 3.4. */
  async upsert(org: SystemOrganization): Promise<SystemOrganization> {
    if (USE_MOCKS) {
      await delay(300);
      return upsertMockOrg(org);
    }
    return apiClient.put<SystemOrganization>(`/organizations/${org.id}`, org);
  },

  async delete(id: string): Promise<void> {
    if (USE_MOCKS) {
      await delay(300);
      deleteSystemOrganization(id);
      return;
    }
    return apiClient.delete<void>(`/organizations/${id}`);
  },
};

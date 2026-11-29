import type { SystemOrganization } from "@/types/organization.types";

export interface OrganizationLimits {
  organizationId: string | null;
  organizationName: string;
  maxUsers: number;
  currentUserCount: number;
  remainingSlots: number;
  usagePercent: number;
  isAtLimit: boolean;
  isNearLimit: boolean;
  canAddUser: boolean;
  limitStatus: "healthy" | "near" | "full";
}

/** Usage at or above this percentage (and below the limit) counts as "near". */
export const NEAR_LIMIT_PERCENT = 90;

/**
 * User-limit fields for an organization. A missing organization yields a full,
 * locked state (`canAddUser: false`) named after `fallbackName`.
 */
export function deriveOrganizationLimits(
  org: Pick<SystemOrganization, "id" | "name" | "maxUsers" | "currentUserCount"> | null,
  fallbackName: string,
): OrganizationLimits {
  if (!org) {
    return {
      organizationId: null,
      organizationName: fallbackName,
      maxUsers: 0,
      currentUserCount: 0,
      remainingSlots: 0,
      usagePercent: 0,
      isAtLimit: true,
      isNearLimit: true,
      canAddUser: false,
      limitStatus: "full",
    };
  }

  const { maxUsers, currentUserCount } = org;
  const usagePercent = maxUsers > 0 ? Math.round((currentUserCount / maxUsers) * 100) : 0;
  const isAtLimit = currentUserCount >= maxUsers;
  const isNearLimit = usagePercent >= NEAR_LIMIT_PERCENT && !isAtLimit;

  return {
    organizationId: org.id,
    organizationName: org.name,
    maxUsers,
    currentUserCount,
    remainingSlots: Math.max(0, maxUsers - currentUserCount),
    usagePercent,
    isAtLimit,
    isNearLimit,
    canAddUser: !isAtLimit,
    limitStatus: isAtLimit ? "full" : isNearLimit ? "near" : "healthy",
  };
}

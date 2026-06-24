import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import {
  getSystemOrganizations,
  ORG_LIMITS_UPDATE_EVENT,
} from "@/data/mock-system-organizations";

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

/**
 * Resolves the current user's SystemOrganization (matching by name from the
 * lightweight auth Organization), and derives user-limit fields from it.
 */
export function useOrganizationLimits(): OrganizationLimits {
  const { organization } = useAuth();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const refresh = () => setTick((n) => n + 1);
    window.addEventListener(ORG_LIMITS_UPDATE_EVENT, refresh);
    return () => window.removeEventListener(ORG_LIMITS_UPDATE_EVENT, refresh);
  }, []);

  return useMemo(() => {
    const orgs = getSystemOrganizations();
    const sysOrg =
      orgs.find((o) => organization && o.name === organization.name) ?? null;

    if (!sysOrg) {
      return {
        organizationId: null,
        organizationName: organization?.name ?? "",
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

    const remainingSlots = Math.max(0, sysOrg.maxUsers - sysOrg.currentUserCount);
    const usagePercent =
      sysOrg.maxUsers > 0
        ? Math.round((sysOrg.currentUserCount / sysOrg.maxUsers) * 100)
        : 0;
    const isAtLimit = sysOrg.currentUserCount >= sysOrg.maxUsers;
    const isNearLimit = usagePercent >= 90 && !isAtLimit;
    const canAddUser = !isAtLimit;
    const limitStatus: OrganizationLimits["limitStatus"] = isAtLimit
      ? "full"
      : isNearLimit
        ? "near"
        : "healthy";

    return {
      organizationId: sysOrg.id,
      organizationName: sysOrg.name,
      maxUsers: sysOrg.maxUsers,
      currentUserCount: sysOrg.currentUserCount,
      remainingSlots,
      usagePercent,
      isAtLimit,
      isNearLimit,
      canAddUser,
      limitStatus,
    };
    // tick forces re-derivation when org-limits-change fires
  }, [organization, tick]);
}

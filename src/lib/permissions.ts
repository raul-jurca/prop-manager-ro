import type { Role } from "@/lib/roles";

/**
 * Role hierarchy — higher number = more privilege.
 * SYSTEM_ADMINISTRATOR sits above everything.
 */
export const ROLE_HIERARCHY: Record<Role, number> = {
  SYSTEM_ADMINISTRATOR: 100,
  SUPER_USER: 80,
  PUBLISHING_MANAGER: 40,
  AGENT: 20,
  OWNER: 15,
  DEVELOPER: 10,
};

export function hasMinimumRole(userRole: Role, minimumRole: Role): boolean {
  return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[minimumRole];
}

export function isSystemAdmin(role: Role): boolean {
  return role === "SYSTEM_ADMINISTRATOR";
}

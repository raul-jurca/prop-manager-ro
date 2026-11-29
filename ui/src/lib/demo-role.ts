import type { Role } from "@/lib/roles";

// Demo-mode only: the role picked via the demo buttons / role switcher.
export const ROLE_STORAGE_KEY = "demo-role";

const VALID_ROLES: Role[] = [
  "SYSTEM_ADMINISTRATOR",
  "OWNER",
  "AGENT",
  "PUBLISHING_MANAGER",
  "ORG_ADMIN",
  "DEVELOPER",
];

export function readStoredRole(): Role {
  if (typeof window === "undefined") return "OWNER";
  try {
    const v = window.localStorage.getItem(ROLE_STORAGE_KEY);
    // Migrate legacy stored role.
    if (v === "SUPER_USER") {
      window.localStorage.setItem(ROLE_STORAGE_KEY, "ORG_ADMIN");
      return "ORG_ADMIN";
    }
    if (v && (VALID_ROLES as string[]).includes(v)) return v as Role;
  } catch {
    // ignore storage read errors (e.g. storage disabled/unavailable)
  }
  return "OWNER";
}

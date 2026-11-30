// Legacy Romanian URLs from the prototype. Each is now a thin route that redirects to its
// modern equivalent (role-aware where the equivalent depends on the role), so bookmarks and
// old notification links keep working. See `LegacyRedirect`.
import type { Role } from "@/lib/roles";

export const LEGACY_PATHS = [
  "/calendar",
  "/venituri",
  "/proprietati",
  "/organizatii",
  "/setari",
  "/loguri",
  "/platforme",
  "/publicate",
  "/trimitere",
  "/fotografii",
  "/checklist",
] as const;

export type LegacyPath = (typeof LEGACY_PATHS)[number];

/** Where a legacy path sends a signed-in user of `role`. */
export function legacyRedirect(path: LegacyPath, role: Role) {
  switch (path) {
    case "/calendar":
      return "/owner/calendar";
    case "/venituri":
      return "/owner/reports";
    case "/proprietati":
      if (role === "OWNER") return "/owner/properties";
      if (role === "AGENT") return "/agent/properties";
      if (role === "ORG_ADMIN") return "/org/properties";
      return "/";
    case "/organizatii":
      if (role === "SYSTEM_ADMINISTRATOR") return "/system/organizations";
      if (role === "ORG_ADMIN") return "/org/details";
      return "/";
    case "/setari":
      return "/settings/profile";
    case "/loguri":
      return role === "SYSTEM_ADMINISTRATOR" ? "/system/logs" : "/";
    case "/platforme":
      return "/manager/ota";
    case "/publicate":
      return "/aprobari";
    case "/trimitere":
    case "/fotografii":
    case "/checklist":
      return "/anunturi";
  }
}

export type LegacyTarget = ReturnType<typeof legacyRedirect>;

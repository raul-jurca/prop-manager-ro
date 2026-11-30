import { describe, expect, it } from "vitest";
import { legacyRedirect, type LegacyPath } from "@/lib/legacy-routes";
import { ROLE_ORDER, type Role } from "@/lib/roles";

const SAME_FOR_EVERY_ROLE: [LegacyPath, string][] = [
  ["/calendar", "/owner/calendar"],
  ["/venituri", "/owner/reports"],
  ["/setari", "/settings/profile"],
  ["/platforme", "/manager/ota"],
  ["/publicate", "/aprobari"],
  ["/trimitere", "/anunturi"],
  ["/fotografii", "/anunturi"],
  ["/checklist", "/anunturi"],
];

const ROLE_AWARE: Record<"/proprietati" | "/organizatii" | "/loguri", Record<Role, string>> = {
  "/proprietati": {
    SYSTEM_ADMINISTRATOR: "/",
    ORG_ADMIN: "/org/properties",
    PUBLISHING_MANAGER: "/",
    AGENT: "/agent/properties",
    OWNER: "/owner/properties",
    DEVELOPER: "/",
  },
  "/organizatii": {
    SYSTEM_ADMINISTRATOR: "/system/organizations",
    ORG_ADMIN: "/org/details",
    PUBLISHING_MANAGER: "/",
    AGENT: "/",
    OWNER: "/",
    DEVELOPER: "/",
  },
  "/loguri": {
    SYSTEM_ADMINISTRATOR: "/system/logs",
    ORG_ADMIN: "/",
    PUBLISHING_MANAGER: "/",
    AGENT: "/",
    OWNER: "/",
    DEVELOPER: "/",
  },
};

describe("legacyRedirect", () => {
  it.each(
    SAME_FOR_EVERY_ROLE.flatMap(([path, target]) =>
      ROLE_ORDER.map((role) => [path, role, target] as const),
    ),
  )("%s as %s → %s", (path, role, target) => {
    expect(legacyRedirect(path, role)).toBe(target);
  });

  it.each(
    (Object.keys(ROLE_AWARE) as (keyof typeof ROLE_AWARE)[]).flatMap((path) =>
      ROLE_ORDER.map((role) => [path, role, ROLE_AWARE[path][role]] as const),
    ),
  )("%s as %s → %s", (path, role, target) => {
    expect(legacyRedirect(path, role)).toBe(target);
  });
});

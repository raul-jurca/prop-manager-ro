// Pure auth helpers shared by the auth context, AuthGate and the login page.
import type { Role } from "@/lib/roles";

export type DashboardPath = "/system/dashboard" | "/org/details" | "/loguri" | "/";

/** Landing page after sign-in for each role. */
export function resolveDashboardPath(role: Role): DashboardPath {
  switch (role) {
    case "SYSTEM_ADMINISTRATOR":
      return "/system/dashboard";
    case "ORG_ADMIN":
      return "/org/details";
    case "DEVELOPER":
      return "/loguri";
    default:
      return "/";
  }
}

/**
 * Real-mode bootstrap on page load:
 * - `fetch-me` — an access token is stored; `/auth/me` (the api-client refreshes it if expired).
 * - `refresh-then-fetch-me` — no token, but the user did not sign out: try the refresh cookie.
 * - `unauthenticated` — the user signed out explicitly; do not revive the session.
 */
export type BootstrapAction = "fetch-me" | "refresh-then-fetch-me" | "unauthenticated";

export function decideBootstrap(input: { hasToken: boolean; signedOut: boolean }): BootstrapAction {
  if (input.hasToken) return "fetch-me";
  if (input.signedOut) return "unauthenticated";
  return "refresh-then-fetch-me";
}

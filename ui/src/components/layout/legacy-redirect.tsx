import { Navigate } from "@tanstack/react-router";
import { useAuthSession } from "@/lib/auth-context";
import { legacyRedirect, type LegacyPath } from "@/lib/legacy-routes";

/** Body of a legacy Romanian route: replaces the URL with its role-aware modern equivalent. */
export function LegacyRedirect({ path }: { path: LegacyPath }) {
  const { status, role } = useAuthSession();
  // `AuthGate` normally covers this; render nothing until the role is known.
  if (status !== "authenticated" || !role) return null;
  return <Navigate to={legacyRedirect(path, role)} replace />;
}

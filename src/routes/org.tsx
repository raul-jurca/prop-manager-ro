import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/org")({
  component: OrgLayout,
});

function OrgLayout() {
  const { role, organization } = useAuth();

  // Only Org Admins (and System Admins, for support) reach these pages.
  if (role !== "ORG_ADMIN" && role !== "SYSTEM_ADMINISTRATOR") {
    return <Navigate to="/unauthorized" />;
  }

  if (!organization) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Nicio organizație asociată contului tău.
      </div>
    );
  }

  return <Outlet />;
}

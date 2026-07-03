import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { isSystemAdmin } from "@/lib/permissions";
import { SystemAdminShell } from "@/components/layouts/system-admin-shell";

export const Route = createFileRoute("/system")({
  component: SystemLayout,
});

function SystemLayout() {
  const { role } = useAuth();

  if (!isSystemAdmin(role)) {
    return <Navigate to="/unauthorized" />;
  }

  return (
    <SystemAdminShell>
      <Outlet />
    </SystemAdminShell>
  );
}

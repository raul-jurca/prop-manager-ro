import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/org")({
  component: OrgLayout,
});

function OrgLayout() {
  const { t } = useTranslation();
  const { role, organization } = useAuth();

  // Only Org Admins (and System Admins, for support) reach these pages.
  if (role !== "ORG_ADMIN" && role !== "SYSTEM_ADMINISTRATOR") {
    return <Navigate to="/unauthorized" />;
  }

  if (!organization) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        {t("orgAdmin.noOrganization")}
      </div>
    );
  }

  return <Outlet />;
}

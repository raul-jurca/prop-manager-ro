import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AuditLogView } from "@/components/audit/audit-log-view";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/admin/audit-log")({
  component: AuditLogPage,
});

/**
 * ORG_ADMIN sees their own organization (the API forces it); SYSADMIN sees every row,
 * so it also gets the organization filter and column.
 */
function AuditLogPage() {
  const { t } = useTranslation();
  const { role } = useAuth();
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("audit.title")}
        </h2>
        <p className="text-sm text-muted-foreground mt-1">{t("audit.subtitle")}</p>
      </div>
      <AuditLogView showOrganizationFilter={role === "SYSTEM_ADMINISTRATOR"} />
    </div>
  );
}

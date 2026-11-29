import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AuditLogView } from "@/components/audit/audit-log-view";

interface SystemAuditSearch {
  organizationId?: string;
}

export const Route = createFileRoute("/system/audit")({
  validateSearch: (search: Record<string, unknown>): SystemAuditSearch =>
    typeof search.organizationId === "string" && search.organizationId
      ? { organizationId: search.organizationId }
      : {},
  component: SystemAuditPage,
});

function SystemAuditPage() {
  const { t } = useTranslation();
  const { organizationId } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    // `dark` keeps the shared view's theme tokens readable on the system shell's slate chrome.
    <div className="dark space-y-6 text-foreground">
      <div>
        <h1 className="text-2xl font-semibold text-slate-100">{t("system.auditTrail")}</h1>
        <p className="mt-1 text-sm text-slate-400">{t("audit.subtitleSystem")}</p>
      </div>
      <AuditLogView
        showOrganizationFilter
        // The URL owns the organization filter, so reload, back/forward and links agree with it.
        organizationId={organizationId}
        onOrganizationIdChange={(id) =>
          void navigate({ search: id ? { organizationId: id } : {}, replace: true })
        }
        popoverClassName="dark"
      />
    </div>
  );
}

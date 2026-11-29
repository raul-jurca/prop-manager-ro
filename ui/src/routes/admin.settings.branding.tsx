import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useOrganizations } from "@/hooks/queries/use-organizations";
import { OrgBrandingSection } from "@/components/org/org-branding-section";
import { QueryErrorState } from "@/components/shared/query-error-state";

import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/settings/branding")({
  component: BrandingPage,
});

function BrandingPage() {
  const { t } = useTranslation();
  const { role } = useAuth();
  const isSysAdmin = role === "SYSTEM_ADMINISTRATOR";
  const orgsQuery = useOrganizations({ enabled: isSysAdmin });
  const orgs = orgsQuery.data ?? [];

  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const activeOrg = orgs.find((o) => o.id === selectedOrgId) ?? orgs[0];

  if (!isSysAdmin) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          {t("adminUsers.restrictedAccess")}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t("admin.brandingTitle")}</h1>
        <p className="text-sm text-muted-foreground mt-1">{t("admin.brandingSubtitle")}</p>
      </header>

      {orgsQuery.isError ? (
        <QueryErrorState onRetry={() => void orgsQuery.refetch()} />
      ) : orgsQuery.isLoading ? (
        <div className="flex gap-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-40" />
          ))}
        </div>
      ) : (
        <>
          {/* Org tabs */}
          <div className="flex flex-wrap gap-1 border-b border-border">
            {orgs.map((o) => {
              const active = o.id === activeOrg?.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setSelectedOrgId(o.id)}
                  className={cn(
                    "px-4 py-2 text-sm -mb-px border-b-2 transition-colors",
                    active
                      ? "border-indigo-600 text-indigo-600 font-medium"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {o.name}
                </button>
              );
            })}
            <Link
              to="/system/organizations"
              className="px-4 py-2 text-sm -mb-px border-b-2 border-transparent text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              <Plus className="h-4 w-4" />
              {t("admin.addOrganization")}
            </Link>
          </div>

          {activeOrg && (
            <OrgBrandingSection
              key={activeOrg.id}
              orgId={activeOrg.id}
              orgName={activeOrg.name}
              showHeader={false}
              showIdentity
            />
          )}
        </>
      )}
    </div>
  );
}

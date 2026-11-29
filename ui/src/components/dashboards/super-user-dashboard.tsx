import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { KpiSkeletons, TableSkeleton } from "@/components/ui/loading-skeletons";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { useAuth } from "@/lib/auth-context";
import { USE_MOCKS } from "@/lib/use-mocks";
import { useAppTranslation } from "@/hooks/use-app-translation";
import { useLanguage } from "@/hooks/use-language";
import { useOrganization } from "@/hooks/queries/use-organizations";
import { useUsers } from "@/hooks/queries/use-users";
import { useProperties } from "@/hooks/queries/use-properties";
import { useListings } from "@/hooks/queries/use-listings";
import { useRevenueReport } from "@/hooks/queries/use-reports";
import { currentMonthRange } from "@/lib/dashboard-rows";
import { visibleAdminUsers } from "@/lib/user-list";
import { Building, Users, Home, Globe2, Wallet, AlertTriangle } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface KPI {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  accent?: "default" | "warning";
}

export function SuperUserDashboard() {
  const { t } = useAppTranslation();
  const { currentLanguage } = useLanguage();
  const { currentUser, organization, isLoading: authLoading } = useAuth();
  const orgId = organization?.id ?? currentUser.organization_id;
  const orgQuery = useOrganization(orgId);
  const usersQuery = useUsers(orgId);
  const propertiesQuery = useProperties(orgId);
  const listingsQuery = useListings(orgId);
  const range = useMemo(() => currentMonthRange(), []);
  const revenueQuery = useRevenueReport(orgId, range);

  const orgName = orgQuery.data?.name ?? organization?.name;
  const orgUsers = useMemo(() => visibleAdminUsers(usersQuery.data ?? []), [usersQuery.data]);
  const orgProperties = propertiesQuery.data ?? [];
  const orgListings = listingsQuery.data ?? [];
  const liveCount = orgListings.filter((l) => l.status === "LIVE").length;
  const revenue = revenueQuery.data;

  const queries = [orgQuery, usersQuery, propertiesQuery, listingsQuery, revenueQuery];
  // `isLoading` (not `isPending`): a query disabled for lack of an org id never spins forever.
  const isLoading = authLoading || queries.some((q) => q.isLoading);
  const loadFailed = queries.some((q) => q.isError);
  const retry = () => queries.forEach((q) => void q.refetch());

  const kpis: KPI[] = [
    {
      label: t("superDashboard.users"),
      value: String(orgUsers.length),
      hint: t("superDashboard.usersHint"),
      icon: Users,
    },
    {
      label: t("superDashboard.properties"),
      value: String(orgProperties.length),
      hint: t("superDashboard.propertiesHint"),
      icon: Home,
    },
    {
      label: t("superDashboard.liveListings"),
      value: String(liveCount),
      hint: t("superDashboard.liveListingsHint"),
      icon: Globe2,
    },
    {
      label: t("superDashboard.totalListings"),
      value: String(orgListings.length),
      hint: t("superDashboard.totalListingsHint"),
      icon: Building,
    },
    {
      label: t("superDashboard.revenue"),
      value: revenue
        ? `${new Intl.NumberFormat(currentLanguage).format(revenue.total)} ${revenue.currency}`
        : "—",
      hint: t("superDashboard.revenueHint"),
      icon: Wallet,
    },
    {
      label: t("superDashboard.incidents"),
      value: "0",
      hint: t("superDashboard.incidentsHint"),
      icon: AlertTriangle,
    },
  ];

  const orgRows = orgName
    ? [{ id: orgId, name: orgName, userCount: orgUsers.length, propCount: orgProperties.length }]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("superDashboard.title")}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {orgName
              ? t("superDashboard.subtitle", { org: `— ${orgName}` })
              : t("superDashboard.subtitleNoOrg")}
          </p>
        </div>
        {USE_MOCKS && <Badge variant="outline">{t("superDashboard.mockup")}</Badge>}
      </div>

      {loadFailed && <QueryErrorState onRetry={retry} />}

      {isLoading ? (
        <KpiSkeletons count={6} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {kpis.map((k) => {
            const Icon = k.icon;
            return (
              <Card key={k.label}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {k.label}
                  </CardTitle>
                  <Icon className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-semibold text-foreground">{k.value}</div>
                  <p className="text-xs text-muted-foreground mt-1">{k.hint}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("superDashboard.organizations")}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <TableSkeleton columns={3} rows={1} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("superDashboard.organizations")}</TableHead>
                  <TableHead className="text-right">{t("superDashboard.users")}</TableHead>
                  <TableHead className="text-right">{t("superDashboard.properties")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orgRows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className="text-right">{r.userCount}</TableCell>
                    <TableCell className="text-right">{r.propCount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

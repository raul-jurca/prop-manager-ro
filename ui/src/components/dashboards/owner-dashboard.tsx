import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Building2, Wallet, TrendingUp, ListChecks, Plus, Home } from "lucide-react";
import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import { useAuth } from "@/lib/auth-context";
import { AddPropertyDialog } from "@/components/properties/add-property-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiSkeletons, TableSkeleton } from "@/components/ui/loading-skeletons";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { useProperties } from "@/hooks/queries/use-properties";
import { useListings } from "@/hooks/queries/use-listings";
import { useOccupancyReport, useRevenueReport } from "@/hooks/queries/use-reports";
import { USE_MOCKS } from "@/lib/use-mocks";
import {
  buildOwnerRows,
  countLiveListings,
  currentMonthRange,
  DEMO_OWNER_STATS,
  OWNER_DASHBOARD_ROWS,
} from "@/lib/dashboard-rows";

const ronFormatter = new Intl.NumberFormat("ro-RO");

export function OwnerDashboard() {
  const { t } = useTranslation();
  const { currentUser, organization, isLoading: authLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const orgId = organization?.id ?? currentUser.organization_id;
  // The API scopes properties to the signed-in owner. The demo owner's mock
  // properties span both mock orgs, so mock mode lists them all and
  // buildOwnerRows keeps the owner's own.
  const scopeOrgId = USE_MOCKS ? undefined : orgId;
  const propertiesQuery = useProperties(scopeOrgId);
  const listingsQuery = useListings(scopeOrgId);
  const range = useMemo(() => currentMonthRange(), []);
  const revenueQuery = useRevenueReport(orgId, range);
  const occupancyQuery = useOccupancyReport(orgId, range);

  const allRows = useMemo(
    () =>
      buildOwnerRows(
        propertiesQuery.data ?? [],
        listingsQuery.data ?? [],
        currentUser.id,
        USE_MOCKS ? DEMO_OWNER_STATS : undefined,
      ),
    [propertiesQuery.data, listingsQuery.data, currentUser.id],
  );
  const rows = allRows.slice(0, OWNER_DASHBOARD_ROWS);
  const liveListings = useMemo(
    () => countLiveListings(listingsQuery.data ?? [], new Set(allRows.map((r) => r.id))),
    [listingsQuery.data, allRows],
  );
  const cities = useMemo(() => Array.from(new Set(allRows.map((r) => r.city))), [allRows]);

  const isLoading = authLoading || propertiesQuery.isPending || listingsQuery.isPending;
  const loadFailed = propertiesQuery.isError || listingsQuery.isError;
  const retry = () => {
    void propertiesQuery.refetch();
    void listingsQuery.refetch();
  };
  const revenue = revenueQuery.data;
  const occupancy = occupancyQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("dashboard.owner.welcome", { name: currentUser.name.split(" ")[0] })}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {t("dashboard.owner.welcomeSubtitle")}
          </p>
        </div>
        <AddPropertyDialog
          open={open}
          onOpenChange={setOpen}
          ownerId={currentUser.id}
          organizationId={orgId}
        />
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          {t("property.addProperty")}
        </Button>
      </div>

      {isLoading ? (
        <KpiSkeletons count={4} cols="sm:grid-cols-2 lg:grid-cols-4" />
      ) : loadFailed ? null : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("dashboard.owner.totalProperties")}
              </CardTitle>
              <Building2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">{allRows.length}</div>
              {cities.length > 0 && (
                <p className="text-xs text-muted-foreground mt-1">
                  {t("dashboard.owner.inCities", { cities: cities.join(", ") })}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("dashboard.owner.revenueThisMonth")}
              </CardTitle>
              <Wallet className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">
                {revenue ? ronFormatter.format(revenue.total) : "—"}{" "}
                {revenue && (
                  <span className="text-base font-medium text-muted-foreground">
                    {revenue.currency}
                  </span>
                )}
              </div>
              {USE_MOCKS && (
                <p className="text-xs mt-1 inline-flex items-center gap-1 text-emerald-600">
                  <TrendingUp className="h-3.5 w-3.5" />
                  {t("dashboard.owner.revenueChange")}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("dashboard.owner.occupancyRate")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">
                {occupancy ? `${occupancy.averagePct}%` : "—"}
              </div>
              <Progress value={occupancy?.averagePct ?? 0} className="mt-3" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("dashboard.owner.activeListings")}
              </CardTitle>
              <ListChecks className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">{liveListings}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {t("dashboard.owner.activeListingsHint")}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("dashboard.owner.myProperties")}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <TableSkeleton columns={5} rows={5} />
          ) : loadFailed ? (
            <QueryErrorState onRetry={retry} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Home}
              title={t("property.noneAdded")}
              description={t("property.noneAddedDesc")}
              action={
                <Button onClick={() => setOpen(true)}>
                  <Plus className="h-4 w-4" />
                  {t("property.addProperty")}
                </Button>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("property.table.property")}</TableHead>
                  <TableHead>{t("property.table.listingStatus")}</TableHead>
                  <TableHead className="w-[200px]">{t("property.table.occupancy")}</TableHead>
                  <TableHead>{t("property.table.monthlyRevenue")}</TableHead>
                  <TableHead className="text-right">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="font-medium text-foreground">{r.name}</div>
                      <div className="text-xs text-muted-foreground">{r.city}</div>
                    </TableCell>
                    <TableCell>
                      <ListingStatusBadge status={r.listingStatus} />
                    </TableCell>
                    <TableCell>
                      {r.occupancy === null ? (
                        <span className="text-sm text-muted-foreground">—</span>
                      ) : (
                        <div className="flex items-center gap-3">
                          <Progress value={r.occupancy} className="w-28" />
                          <span className="text-sm tabular-nums text-muted-foreground">
                            {r.occupancy}%
                          </span>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {r.revenue === null ? "—" : `${ronFormatter.format(r.revenue)} RON`}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link to="/owner/properties">{t("common.details")}</Link>
                      </Button>
                    </TableCell>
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

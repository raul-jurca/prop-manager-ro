import { useState } from "react";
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
import { properties, listings } from "@/data/mockData";
import type { ListingStatus } from "@/data/mockData";
import { useAuth } from "@/lib/auth-context";
import { AddPropertyDialog } from "@/components/properties/add-property-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiSkeletons, TableSkeleton } from "@/components/ui/loading-skeletons";

interface OwnerProperty {
  id: string;
  name: string;
  city: string;
  listingStatus: ListingStatus;
  occupancy: number;
  revenue: number;
}

function buildRows(ownerId: string): OwnerProperty[] {
  const occupancyByProp: Record<string, number> = {
    "prop-1": 86,
    "prop-2": 74,
    "prop-3": 62,
    "prop-4": 0,
  };
  const revenueByProp: Record<string, number> = {
    "prop-1": 6240,
    "prop-2": 4180,
    "prop-3": 2030,
    "prop-4": 0,
  };
  return properties
    .filter((p) => p.owner_id === ownerId)
    .slice(0, 3)
    .map((p) => {
      const listing = listings.find((l) => l.property_id === p.id);
      return {
        id: p.id,
        name: p.name,
        city: p.city,
        listingStatus: listing?.status ?? "DRAFT",
        occupancy: occupancyByProp[p.id] ?? 0,
        revenue: revenueByProp[p.id] ?? 0,
      };
    });
}

const ronFormatter = new Intl.NumberFormat("ro-RO");

export function OwnerDashboard() {
  const { t } = useTranslation();
  const { currentUser, isLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const rows = buildRows(currentUser.id);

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
          organizationId={currentUser.organization_id}
        />
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          {t("property.addProperty")}
        </Button>
      </div>

      {isLoading ? (
        <KpiSkeletons count={4} cols="sm:grid-cols-2 lg:grid-cols-4" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("dashboard.owner.totalProperties")}
              </CardTitle>
              <Building2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">3</div>
              <p className="text-xs text-muted-foreground mt-1">
                {t("dashboard.owner.totalPropertiesHint")}
              </p>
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
                12.450 <span className="text-base font-medium text-muted-foreground">RON</span>
              </div>
              <p className="text-xs mt-1 inline-flex items-center gap-1 text-emerald-600">
                <TrendingUp className="h-3.5 w-3.5" />
                {t("dashboard.owner.revenueChange")}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("dashboard.owner.occupancyRate")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">78%</div>
              <Progress value={78} className="mt-3" />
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
              <div className="text-2xl font-semibold text-foreground">2</div>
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
                      <div className="flex items-center gap-3">
                        <Progress value={r.occupancy} className="w-28" />
                        <span className="text-sm tabular-nums text-muted-foreground">
                          {r.occupancy}%
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {ronFormatter.format(r.revenue)} RON
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link to="/owner/properties">
                          {t("common.details")}
                        </Link>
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

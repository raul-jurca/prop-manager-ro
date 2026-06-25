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
import { useAuth } from "@/lib/auth-context";
import { useAppTranslation } from "@/hooks/use-app-translation";
import {
  organizations,
  users,
  properties,
  listings,
} from "@/data/mockData";
import {
  Building,
  Users,
  Home,
  Globe2,
  Wallet,
  AlertTriangle,
} from "lucide-react";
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
  const { currentUser } = useAuth();
  const orgId = currentUser.organization_id;
  const org = organizations.find((o) => o.id === orgId);
  const orgUsers = users.filter((u) => u.organization_id === orgId);
  const orgProperties = properties.filter((p) => p.organization_id === orgId);
  const orgListings = listings.filter((l) =>
    orgProperties.some((p) => p.id === l.property_id),
  );
  const liveCount = orgListings.filter((l) => l.status === "LIVE").length;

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
      value: "12.840 RON",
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

  const orgRows = org
    ? [{ ...org, userCount: orgUsers.length, propCount: orgProperties.length }]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("superDashboard.title")}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {org
              ? t("superDashboard.subtitle", { org: `— ${org.name}` })
              : t("superDashboard.subtitleNoOrg")}
          </p>
        </div>
        <Badge variant="outline">{t("superDashboard.mockup")}</Badge>
      </div>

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
                <div className="text-2xl font-semibold text-foreground">
                  {k.value}
                </div>
                <p className="text-xs text-muted-foreground mt-1">{k.hint}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("superDashboard.organizations")}</CardTitle>
        </CardHeader>
        <CardContent>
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
        </CardContent>
      </Card>
    </div>
  );
}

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
  // Scope all data to the current Org Admin's organization.
  // Falls back to the first org if unresolved (defensive only).
  const orgId = organizations[1]?.id ?? organizations[0]?.id ?? "";
  const org = organizations.find((o) => o.id === orgId);
  const orgUsers = users.filter((u) => u.organization_id === orgId);
  const orgProperties = properties.filter((p) => p.organization_id === orgId);
  const orgListings = listings.filter((l) =>
    orgProperties.some((p) => p.id === l.property_id),
  );
  const liveCount = orgListings.filter((l) => l.status === "LIVE").length;

  const kpis: KPI[] = [
    {
      label: "Utilizatori",
      value: String(orgUsers.length),
      hint: "Conturi în organizație",
      icon: Users,
    },
    {
      label: "Proprietăți",
      value: String(orgProperties.length),
      hint: "Înregistrate în organizație",
      icon: Home,
    },
    {
      label: "Anunțuri live",
      value: String(liveCount),
      hint: "Publicate pe canale OTA",
      icon: Globe2,
    },
    {
      label: "Total anunțuri",
      value: String(orgListings.length),
      hint: "Toate statusurile",
      icon: Building,
    },
    {
      label: "Venituri organizație",
      value: "12.840 RON",
      hint: "Luna curentă",
      icon: Wallet,
    },
    {
      label: "Incidente OTA",
      value: "0",
      hint: "Ultimele 24 de ore",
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
            Panou Administrator Organizație
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Vedere de ansamblu asupra organizației tale {org ? `— ${org.name}` : ""}.
          </p>
        </div>
        <Badge variant="outline">Mockup</Badge>
      </div>

      {/* KPI cards */}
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

      {/* Organizations table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Organizații</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Organizație</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Utilizatori</TableHead>
                <TableHead>Proprietăți</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orgRows.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">{o.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {o.cui} · {o.city}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{o.plan ?? "Starter"}</Badge>
                  </TableCell>
                  <TableCell className="text-sm">{o.userCount}</TableCell>
                  <TableCell className="text-sm">{o.propCount}</TableCell>
                  <TableCell>
                    {o.status === "SUSPENDED" ? (
                      <Badge className="bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 hover:bg-red-100">
                        Suspendat
                      </Badge>
                    ) : (
                      <Badge className="bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 hover:bg-green-100">
                        Activ
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/lib/auth-context";
import { useListings } from "@/hooks/queries/use-listings";
import { useProperties } from "@/hooks/queries/use-properties";
import { useUsers } from "@/hooks/queries/use-users";

import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ListingStatusBadge } from "@/components/listings/listing-status-badge";

export const Route = createFileRoute("/org/listings")({
  component: OrgListingsPage,
});

function OrgListingsPage() {
  const { t } = useTranslation();
  const { organization } = useAuth();
  const orgId = organization!.id;
  const [search, setSearch] = useState("");

  const { data: orgListings = [] } = useListings(orgId);
  const { data: orgProperties = [] } = useProperties(orgId);
  const { data: allUsers = [] } = useUsers();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orgListings;
    return orgListings.filter((l) => l.title.toLowerCase().includes(q));
  }, [orgListings, search]);

  const propertyName = (id: string) =>
    orgProperties.find((p) => p.id === id)?.name ?? "—";
  const agentName = (id: string) =>
    allUsers.find((u) => u.id === id)?.name ?? "—";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("orgAdmin.listings.title")}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {t("orgAdmin.listings.subtitle", { count: orgListings.length })}
        </p>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={t("orgAdmin.listings.searchPlaceholder")}
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("orgAdmin.listings.tableTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("orgAdmin.listings.colTitle")}</TableHead>
                <TableHead>{t("orgAdmin.listings.colProperty")}</TableHead>
                <TableHead>{t("orgAdmin.listings.colStatus")}</TableHead>
                <TableHead>{t("orgAdmin.listings.colAgent")}</TableHead>
                <TableHead>{t("orgAdmin.listings.colUpdated")}</TableHead>
                <TableHead>{t("orgAdmin.listings.colOta")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-medium">{l.title}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {propertyName(l.property_id)}
                  </TableCell>
                  <TableCell>
                    <ListingStatusBadge status={l.status} />
                  </TableCell>
                  <TableCell className="text-sm">
                    {agentName(l.assigned_agent_id)}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {l.updated_at}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {l.ota_platforms.length ? l.ota_platforms.join(", ") : "—"}
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-sm text-muted-foreground py-8">
                    {t("orgAdmin.listings.empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

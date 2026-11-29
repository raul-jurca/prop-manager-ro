import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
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
import { QueryErrorState } from "@/components/shared/query-error-state";
import { TableSkeleton } from "@/components/ui/skeletons";
import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import { useListings } from "@/hooks/queries/use-listings";
import { useProperties } from "@/hooks/queries/use-properties";
import { useLanguage } from "@/hooks/use-language";
import { useAuth } from "@/lib/auth-context";
import { formatDate } from "@/lib/format-date";
import { USE_MOCKS } from "@/lib/use-mocks";

export const Route = createFileRoute("/anunturi")({
  component: AnunturiPage,
});

function AnunturiPage() {
  const { t } = useTranslation();
  const { currentLanguage } = useLanguage();
  const { organization } = useAuth();
  const listingsQuery = useListings(organization?.id);
  const propertiesQuery = useProperties(organization?.id);

  const propertyNames = useMemo(
    () => new Map((propertiesQuery.data ?? []).map((p) => [p.id, p.name])),
    [propertiesQuery.data],
  );

  let body;
  if (listingsQuery.isPending || propertiesQuery.isPending) {
    body = <TableSkeleton rows={4} columns={4} />;
  } else if (listingsQuery.isError || propertiesQuery.isError) {
    body = (
      <QueryErrorState
        onRetry={() => {
          if (listingsQuery.isError) void listingsQuery.refetch();
          if (propertiesQuery.isError) void propertiesQuery.refetch();
        }}
      />
    );
  } else {
    body = (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("anunturi.colTitle")}</TableHead>
            <TableHead>{t("anunturi.colProperty")}</TableHead>
            <TableHead>{t("anunturi.colStatus")}</TableHead>
            <TableHead className="text-right">{t("anunturi.colUpdated")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {listingsQuery.data.map((l) => (
            <TableRow key={l.id}>
              <TableCell className="font-medium">{l.title}</TableCell>
              <TableCell className="text-muted-foreground">
                {propertyNames.get(l.property_id) ?? "—"}
              </TableCell>
              <TableCell>
                <ListingStatusBadge status={l.status} />
              </TableCell>
              <TableCell className="text-right text-muted-foreground">
                {formatDate(l.updated_at, currentLanguage)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("anunturi.title")}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">{t("anunturi.description")}</p>
        </div>
        {USE_MOCKS && <Badge variant="outline">{t("placeholder.mockup")}</Badge>}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("anunturi.listTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">{body}</CardContent>
      </Card>
    </div>
  );
}

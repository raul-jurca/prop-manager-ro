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
import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import { listings, properties } from "@/data/mockData";

export const Route = createFileRoute("/anunturi")({
  component: AnunturiPage,
});

function AnunturiPage() {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("anunturi.title")}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {t("anunturi.description")}
          </p>
        </div>
        <Badge variant="outline">{t("placeholder.mockup")}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("anunturi.listTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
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
              {listings.map((l) => {
                const property = properties.find((p) => p.id === l.property_id);
                return (
                  <TableRow key={l.id}>
                    <TableCell className="font-medium">{l.title}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {property?.name ?? "—"}
                    </TableCell>
                    <TableCell>
                      <ListingStatusBadge status={l.status} />
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {l.updated_at}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

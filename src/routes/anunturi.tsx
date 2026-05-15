import { createFileRoute } from "@tanstack/react-router";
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
  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Anunțuri
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Toate anunțurile aflate în pregătire sau publicate.
          </p>
        </div>
        <Badge variant="outline">Mockup</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Listă anunțuri</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Titlu</TableHead>
                <TableHead>Proprietate</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actualizat</TableHead>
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

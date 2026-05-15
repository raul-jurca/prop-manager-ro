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

export const Route = createFileRoute("/audit")({
  component: AuditLog,
});

interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  target: string;
  type: "info" | "warning" | "danger";
}

const ENTRIES: AuditEntry[] = [
  { id: "a1", timestamp: "2025-05-15 14:22", actor: "Elena Vasile", action: "Activare utilizator", target: "Diana Toma", type: "info" },
  { id: "a2", timestamp: "2025-05-15 11:08", actor: "Cristian Dumitru", action: "Aprobare listing", target: "Apartament boutique Centrul Vechi", type: "info" },
  { id: "a3", timestamp: "2025-05-14 18:45", actor: "Maria Ionescu", action: "Trimitere spre aprobare", target: "Studio modern lângă Herăstrău", type: "info" },
  { id: "a4", timestamp: "2025-05-14 09:30", actor: "Cristian Dumitru", action: "Returnare la agent", target: "Casă tradițională Sibiu", type: "warning" },
  { id: "a5", timestamp: "2025-05-13 16:12", actor: "Sistem", action: "Eroare sincronizare OTA", target: "Booking.com", type: "danger" },
  { id: "a6", timestamp: "2025-05-13 10:00", actor: "Elena Vasile", action: "Modificare rol", target: "Radu Marin → DEVELOPER", type: "info" },
];

function AuditLog() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Audit Log
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Istoricul acțiunilor importante de pe întreaga platformă.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Activitate recentă</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Utilizator</TableHead>
                <TableHead>Acțiune</TableHead>
                <TableHead>Țintă</TableHead>
                <TableHead>Tip</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ENTRIES.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="text-sm text-muted-foreground">
                    {e.timestamp}
                  </TableCell>
                  <TableCell className="text-sm">{e.actor}</TableCell>
                  <TableCell className="text-sm font-medium text-foreground">
                    {e.action}
                  </TableCell>
                  <TableCell className="text-sm">{e.target}</TableCell>
                  <TableCell>
                    {e.type === "danger" ? (
                      <Badge className="bg-red-100 text-red-700 hover:bg-red-100">
                        Eroare
                      </Badge>
                    ) : e.type === "warning" ? (
                      <Badge className="bg-orange-100 text-orange-700 hover:bg-orange-100">
                        Atenție
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Info</Badge>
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

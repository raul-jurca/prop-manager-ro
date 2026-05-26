import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, ChevronRight } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import { listings, properties, users } from "@/data/mockData";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/aprobari")({
  component: AprobariPage,
});

function AprobariPage() {
  const { role } = useAuth();

  if (role !== "PUBLISHING_MANAGER") {
    return (
      <EmptyState
        title="Acces restricționat"
        description="Această pagină este disponibilă doar pentru rolul Manager Publicare."
      />
    );
  }

  const queue = listings.filter(
    (l) => l.status === "PENDING_APPROVAL" || l.status === "READY_FOR_APPROVAL",
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Aprobări</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Anunțuri în așteptare pentru aprobare și publicare.
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          {queue.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={CheckCircle2}
                title="Niciun listing în așteptare"
                description="Toate listing-urile au fost procesate."
              />
            </div>
          ) : (
            <ul className="divide-y">
              {queue.map((l) => {
                const property = properties.find((p) => p.id === l.property_id);
                const agent = users.find((u) => u.id === l.assigned_agent_id);
                return (
                  <li
                    key={l.id}
                    className="flex items-center gap-4 p-4 hover:bg-muted/40 transition-colors"
                  >
                    <img
                      src={property?.thumbnail_url}
                      alt={property?.name ?? ""}
                      className="h-12 w-16 rounded object-cover"
                      loading="lazy"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{l.title}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {property?.city} · Trimis de {agent?.name ?? "—"}
                      </div>
                    </div>
                    <ListingStatusBadge status={l.status} />
                    <Badge variant="outline" className="hidden md:inline-flex">
                      {l.updated_at}
                    </Badge>
                    <Button asChild size="sm">
                      <Link
                        to="/manager/listings/$id/review"
                        params={{ id: l.id }}
                      >
                        Revizuiește
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

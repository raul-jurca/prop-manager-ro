import { useState, useMemo } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ListChecks,
  Send,
  AlertTriangle,
  Eye,
  Pencil,
  ArrowUpRight,
  Filter,
} from "lucide-react";
import { ListingStatusBadge, getListingStatusLabel } from "@/components/listings/listing-status-badge";
import { properties, listings } from "@/data/mockData";
import type { Listing, ListingStatus } from "@/data/mockData";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiSkeletons, TableSkeleton } from "@/components/ui/loading-skeletons";
import { Inbox } from "lucide-react";
import { Link } from "@tanstack/react-router";

// Mock checklist progress per listing (0-100)
const CHECKLIST_PROGRESS: Record<string, number> = {
  "list-1": 100,
  "list-2": 100,
  "list-3": 75,
  "list-4": 60,
  "list-5": 100,
  "list-6": 100,
};

const FILTERABLE_STATUSES: { value: "ALL" | ListingStatus; label: string }[] = [
  { value: "ALL", label: "Toate statusurile" },
  { value: "IN_PROGRESS", label: getListingStatusLabel("IN_PROGRESS") },
  { value: "READY_FOR_APPROVAL", label: getListingStatusLabel("READY_FOR_APPROVAL") },
  { value: "PENDING_APPROVAL", label: getListingStatusLabel("PENDING_APPROVAL") },
  { value: "RETURNED_TO_AGENT", label: getListingStatusLabel("RETURNED_TO_AGENT") },
  { value: "LIVE", label: getListingStatusLabel("LIVE") },
  { value: "ARCHIVED", label: getListingStatusLabel("ARCHIVED") },
];

interface AgentListingRow {
  id: string;
  propertyName: string;
  propertyCity: string;
  status: ListingStatus;
  checklistProgress: number;
  updatedAt: string;
}

function buildRows(agentId: string): AgentListingRow[] {
  return listings
    .filter((l) => l.assigned_agent_id === agentId)
    .map((l) => {
      const property = properties.find((p) => p.id === l.property_id);
      return {
        id: l.id,
        propertyName: property?.name ?? l.title,
        propertyCity: property?.city ?? "",
        status: l.status,
        checklistProgress: CHECKLIST_PROGRESS[l.id] ?? 0,
        updatedAt: l.updated_at,
      };
    });
}

function formatDateRo(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  return `${d}.${m}.${y}`;
}

export function AgentDashboard() {
  const { currentUser, isLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<"ALL" | ListingStatus>("ALL");
  const [localListings, setLocalListings] = useState<Listing[]>([...listings]);

  const allRows = useMemo(() => {
    const base = buildRows(currentUser.id);
    return base.map((row) => {
      const updated = localListings.find((l) => l.id === row.id);
      if (updated) return { ...row, status: updated.status };
      return row;
    });
  }, [currentUser.id, localListings]);

  const rows = useMemo(
    () =>
      allRows.filter((row) =>
        statusFilter === "ALL" ? true : row.status === statusFilter,
      ),
    [allRows, statusFilter],
  );

  const inProgressCount = 4;
  const pendingCount = 2;
  const returnedCount = 1;

  function handleSendForApproval(listingId: string) {
    setLocalListings((prev) =>
      prev.map((l) =>
        l.id === listingId ? { ...l, status: "PENDING_APPROVAL" as ListingStatus } : l
      )
    );
  }

  function getActions(row: AgentListingRow) {
    switch (row.status) {
      case "IN_PROGRESS":
        const canSubmit = row.checklistProgress >= 100;
        return (
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm">
              <Pencil className="h-3.5 w-3.5 mr-1" />
              Editează
            </Button>
            <Button
              variant="default"
              size="sm"
              disabled={!canSubmit}
              onClick={() => handleSendForApproval(row.id)}
            >
              <Send className="h-3.5 w-3.5 mr-1" />
              Trimite spre aprobare
            </Button>
          </div>
        );
      case "RETURNED_TO_AGENT":
        return (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-50 hover:text-orange-800"
            >
              <Pencil className="h-3.5 w-3.5 mr-1" />
              Editează
            </Button>
          </div>
        );
      case "PENDING_APPROVAL":
        return (
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm">
              <Eye className="h-3.5 w-3.5 mr-1" />
              Vezi
            </Button>
          </div>
        );
      default:
        return (
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm">
              <Eye className="h-3.5 w-3.5 mr-1" />
              Vezi
            </Button>
          </div>
        );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Bine ai venit, {currentUser.name.split(" ")[0]}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Panou agent — gestionează listing-urile atribuite.
          </p>
        </div>
        <Badge variant="outline">Mockup</Badge>
      </div>

      {/* KPI Cards */}
      {isLoading ? (
        <KpiSkeletons count={3} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Listing-uri în lucru
              </CardTitle>
              <ListChecks className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">{inProgressCount}</div>
              <p className="text-xs text-muted-foreground mt-1">
                Necesită atenție
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Trimise spre aprobare
              </CardTitle>
              <Send className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">{pendingCount}</div>
              <p className="text-xs text-muted-foreground mt-1">
                Așteaptă decizia managerului
              </p>
            </CardContent>
          </Card>

          <Card className="border-red-200 bg-red-50/30 dark:border-red-900 dark:bg-red-950/20">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-red-700 dark:text-red-300">
                Returnate pentru corecții
              </CardTitle>
              <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-red-700 dark:text-red-300">
                {returnedCount}
              </div>
              <p className="text-xs text-red-600/80 dark:text-red-400/80 mt-1 inline-flex items-center gap-1">
                <ArrowUpRight className="h-3 w-3" />
                Necesită corecții urgente
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Filter + Table */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <CardTitle className="text-base">Listing-urile mele</CardTitle>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "ALL" | ListingStatus)}
            >
              <SelectTrigger className="w-[220px]">
                <SelectValue placeholder="Filtrează după status" />
              </SelectTrigger>
              <SelectContent>
                {FILTERABLE_STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <TableSkeleton columns={5} rows={5} />
          ) : allRows.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="Nu ai niciun listing încă"
              description="Începe prin a crea primul tău listing pentru o proprietate atribuită."
              action={
                <Button asChild>
                  <Link to="/anunturi">Creează primul tău listing</Link>
                </Button>
              }
            />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Filter}
              title="Niciun rezultat"
              description="Nicio listare găsită pentru filtrul selectat."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Proprietate</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[200px]">Progres checklist</TableHead>
                  <TableHead>Ultima modificare</TableHead>
                  <TableHead className="text-right">Acțiuni</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={cn(
                      row.status === "RETURNED_TO_AGENT" && "bg-red-50/40 dark:bg-red-950/10"
                    )}
                  >
                    <TableCell>
                      <div className="font-medium text-foreground">{row.propertyName}</div>
                      <div className="text-xs text-muted-foreground">{row.propertyCity}</div>
                    </TableCell>
                    <TableCell>
                      <ListingStatusBadge status={row.status} />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Progress value={row.checklistProgress} className="w-28" />
                        <span
                          className={cn(
                            "text-sm tabular-nums",
                            row.checklistProgress < 100
                              ? "text-muted-foreground"
                              : "text-emerald-600 dark:text-emerald-300 font-medium"
                          )}
                        >
                          {row.checklistProgress}%
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {formatDateRo(row.updatedAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      {getActions(row)}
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

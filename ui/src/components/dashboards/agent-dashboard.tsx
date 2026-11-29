import { useMemo, useState } from "react";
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
import { ListChecks, Send, AlertTriangle, Eye, Pencil, ArrowUpRight, Filter } from "lucide-react";
import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import type { ListingStatus } from "@/types/listing.types";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiSkeletons, TableSkeleton } from "@/components/ui/loading-skeletons";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { Inbox } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  useListingChecklistPercents,
  useListings,
  useSubmitListingForApproval,
} from "@/hooks/queries/use-listings";
import { useProperties } from "@/hooks/queries/use-properties";
import { USE_MOCKS } from "@/lib/use-mocks";
import { formatDate } from "@/lib/format-date";
import { listingSubmitErrorToast } from "@/lib/mutation-errors";
import {
  buildAgentRows,
  canSendForApproval,
  CHECKLIST_STATUSES,
  countAgentRows,
  DEMO_CHECKLIST_PROGRESS,
  SENDABLE_STATUSES,
  type AgentDashboardRow,
} from "@/lib/dashboard-rows";

const FILTERABLE_STATUSES: ("ALL" | ListingStatus)[] = [
  "ALL",
  "IN_PROGRESS",
  "READY_FOR_APPROVAL",
  "PENDING_APPROVAL",
  "RETURNED_TO_AGENT",
  "LIVE",
  "ARCHIVED",
];

export function AgentDashboard() {
  const { t, i18n } = useTranslation();
  const { currentUser, organization, isLoading: authLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<"ALL" | ListingStatus>("ALL");
  // The demo agent's mock listings span both mock orgs, so mock mode lists them
  // all; buildAgentRows keeps the ones assigned to the signed-in agent.
  const scopeOrgId = USE_MOCKS ? undefined : (organization?.id ?? currentUser.organization_id);
  const listingsQuery = useListings(scopeOrgId);
  const propertiesQuery = useProperties(scopeOrgId);
  const submitMutation = useSubmitListingForApproval();

  const checklistIds = useMemo(
    () =>
      (listingsQuery.data ?? [])
        .filter((l) => l.assigned_agent_id === currentUser.id && CHECKLIST_STATUSES.has(l.status))
        .map((l) => l.id),
    [listingsQuery.data, currentUser.id],
  );
  const checklistPercents = useListingChecklistPercents(checklistIds);

  const allRows = useMemo(
    () =>
      buildAgentRows(
        listingsQuery.data ?? [],
        propertiesQuery.data ?? [],
        currentUser.id,
        // The mock checklist only knows the title; demo mode keeps the seeded figures.
        USE_MOCKS ? { ...checklistPercents, ...DEMO_CHECKLIST_PROGRESS } : checklistPercents,
      ),
    [listingsQuery.data, propertiesQuery.data, currentUser.id, checklistPercents],
  );

  const rows = useMemo(
    () => allRows.filter((row) => (statusFilter === "ALL" ? true : row.status === statusFilter)),
    [allRows, statusFilter],
  );

  const counts = useMemo(() => countAgentRows(allRows), [allRows]);
  const isLoading = authLoading || listingsQuery.isPending || propertiesQuery.isPending;
  const loadFailed = listingsQuery.isError || propertiesQuery.isError;
  const retry = () => {
    void listingsQuery.refetch();
    void propertiesQuery.refetch();
  };

  function handleSendForApproval(listingId: string) {
    submitMutation.mutate(listingId, {
      onSuccess: () => toast.success(t("agent.dashboard.sent")),
      onError: (error) => {
        const { title, description } = listingSubmitErrorToast(error, t);
        toast.error(title, { description });
      },
    });
  }

  function editLink(row: AgentDashboardRow, label: "edit" | "view", className?: string) {
    const Icon = label === "edit" ? Pencil : Eye;
    return (
      <Button variant={className ? "outline" : "ghost"} size="sm" className={className} asChild>
        <Link to="/listings/$id/edit" params={{ id: row.id }}>
          <Icon className="h-3.5 w-3.5 mr-1" />
          {t(`common.${label}`)}
        </Link>
      </Button>
    );
  }

  function getActions(row: AgentDashboardRow) {
    if (SENDABLE_STATUSES.has(row.status)) {
      const sending = submitMutation.isPending && submitMutation.variables === row.id;
      return (
        <div className="flex items-center justify-end gap-2">
          {editLink(row, "edit")}
          <Button
            variant="default"
            size="sm"
            disabled={submitMutation.isPending || !canSendForApproval(row)}
            onClick={() => handleSendForApproval(row.id)}
          >
            <Send className={cn("h-3.5 w-3.5 mr-1", sending && "animate-pulse")} />
            {t("agent.dashboard.send")}
          </Button>
        </div>
      );
    }
    if (row.status === "RETURNED_TO_AGENT" || row.status === "DRAFT") {
      return (
        <div className="flex items-center justify-end gap-2">
          {editLink(
            row,
            "edit",
            row.status === "RETURNED_TO_AGENT"
              ? "border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-50 hover:text-orange-800"
              : undefined,
          )}
        </div>
      );
    }
    return <div className="flex items-center justify-end gap-2">{editLink(row, "view")}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("agent.dashboard.welcome", { name: currentUser.name.split(" ")[0] })}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">{t("agent.dashboard.subtitle")}</p>
        </div>
        {USE_MOCKS && <Badge variant="outline">{t("common.demo")}</Badge>}
      </div>

      {/* KPI Cards */}
      {isLoading ? (
        <KpiSkeletons count={3} />
      ) : loadFailed ? null : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("agent.dashboard.kpiInProgress")}
              </CardTitle>
              <ListChecks className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">{counts.inProgress}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {t("agent.dashboard.kpiInProgressHint")}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("agent.dashboard.kpiSubmitted")}
              </CardTitle>
              <Send className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">{counts.pending}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {t("agent.dashboard.kpiSubmittedHint")}
              </p>
            </CardContent>
          </Card>

          <Card className="border-red-200 bg-red-50/30 dark:border-red-900 dark:bg-red-950/20">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-red-700 dark:text-red-300">
                {t("agent.dashboard.kpiReturned")}
              </CardTitle>
              <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-red-700 dark:text-red-300">
                {counts.returned}
              </div>
              <p className="text-xs text-red-600/80 dark:text-red-400/80 mt-1 inline-flex items-center gap-1">
                <ArrowUpRight className="h-3 w-3" />
                {t("agent.dashboard.kpiReturnedHint")}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Filter + Table */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <CardTitle className="text-base">{t("agent.dashboard.myListings")}</CardTitle>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "ALL" | ListingStatus)}
            >
              <SelectTrigger className="w-[220px]">
                <SelectValue placeholder={t("agent.dashboard.filterByStatus")} />
              </SelectTrigger>
              <SelectContent>
                {FILTERABLE_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s === "ALL" ? t("agent.dashboard.allStatuses") : t(`listing.status.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <TableSkeleton columns={5} rows={5} />
          ) : loadFailed ? (
            <QueryErrorState onRetry={retry} />
          ) : allRows.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title={t("agent.dashboard.noListingsTitle")}
              description={t("agent.dashboard.noListingsDesc")}
              action={
                <Button asChild>
                  <Link to="/anunturi">{t("agent.dashboard.createFirst")}</Link>
                </Button>
              }
            />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Filter}
              title={t("agent.dashboard.noResultsTitle")}
              description={t("agent.dashboard.noResultsDesc")}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("agent.dashboard.colProperty")}</TableHead>
                  <TableHead>{t("common.status")}</TableHead>
                  <TableHead className="w-[200px]">{t("agent.dashboard.colChecklist")}</TableHead>
                  <TableHead>{t("agent.dashboard.colLastUpdated")}</TableHead>
                  <TableHead className="text-right">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={cn(
                      row.status === "RETURNED_TO_AGENT" && "bg-red-50/40 dark:bg-red-950/10",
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
                      {row.checklistProgress === null ? (
                        <span className="text-sm text-muted-foreground">—</span>
                      ) : (
                        <div className="flex items-center gap-3">
                          <Progress value={row.checklistProgress} className="w-28" />
                          <span
                            className={cn(
                              "text-sm tabular-nums",
                              row.checklistProgress < 100
                                ? "text-muted-foreground"
                                : "text-emerald-600 dark:text-emerald-300 font-medium",
                            )}
                          >
                            {row.checklistProgress}%
                          </span>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {formatDate(row.updatedAt, i18n.language)}
                    </TableCell>
                    <TableCell className="text-right">{getActions(row)}</TableCell>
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

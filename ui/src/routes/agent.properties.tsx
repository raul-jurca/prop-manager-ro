import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertTriangle,
  Building2,
  Filter,
  MessageSquare,
  Pencil,
  Search,
  Send,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/loading-skeletons";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import { QueryErrorState } from "@/components/shared/query-error-state";

import { useAuth } from "@/lib/auth-context";
import { counterpart } from "@/lib/message-display";
import { startThreadErrorMessage } from "@/lib/mutation-errors";
import { cn } from "@/lib/utils";
import { USE_MOCKS } from "@/lib/use-mocks";
import { formatDate } from "@/lib/format-date";
import { agentChecklistProgress, DEMO_CHECKLIST_PROGRESS } from "@/lib/dashboard-rows";
import {
  buildAgentPropertyRows,
  checklistListingIds,
  type AgentPropertyRow,
} from "@/lib/agent-properties";
import { useStartThread } from "@/hooks/queries/use-messages";
import { useListingChecklistPercents, useListings } from "@/hooks/queries/use-listings";
import { useProperties } from "@/hooks/queries/use-properties";

export const Route = createFileRoute("/agent/properties")({
  component: AgentPropertiesPage,
});

function AgentPropertiesPage() {
  const { t, i18n } = useTranslation();
  const { role, currentUser, organization } = useAuth();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [contactTarget, setContactTarget] = useState<AgentPropertyRow | null>(null);

  // The demo agent's mock listings span both mock orgs, so mock mode lists them all (as the
  // agent dashboard does); the rows keep the properties assigned to the signed-in agent.
  const scopeOrgId = USE_MOCKS ? undefined : (organization?.id ?? currentUser.organization_id);
  const propertiesQuery = useProperties(scopeOrgId);
  const listingsQuery = useListings(scopeOrgId);

  const rows = useMemo(
    () =>
      buildAgentPropertyRows(propertiesQuery.data ?? [], listingsQuery.data ?? [], currentUser.id),
    [propertiesQuery.data, listingsQuery.data, currentUser.id],
  );
  const checklistIds = useMemo(() => checklistListingIds(rows), [rows]);
  const fetchedPercents = useListingChecklistPercents(checklistIds);
  // The mock checklist only knows the title; demo mode keeps the seeded figures.
  const checklistById = useMemo(
    () => (USE_MOCKS ? { ...fetchedPercents, ...DEMO_CHECKLIST_PROGRESS } : fetchedPercents),
    [fetchedPercents],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (
        q &&
        !r.property.name.toLowerCase().includes(q) &&
        !(r.ownerName?.toLowerCase().includes(q) ?? false) &&
        !r.property.city.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (statusFilter !== "all" && r.listing.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [rows, search, statusFilter]);

  if (role !== "AGENT") {
    return (
      <EmptyState
        title={t("common.accessRestricted")}
        description={t("agent.editor.accessRestrictedAgent")}
        action={
          <Button variant="outline" onClick={() => navigate({ to: "/" })}>
            {t("agent.editor.backToDashboard")}
          </Button>
        }
      />
    );
  }

  const isLoading = propertiesQuery.isPending || listingsQuery.isPending;
  const loadFailed = propertiesQuery.isError || listingsQuery.isError;
  const retry = () => {
    if (propertiesQuery.isError) void propertiesQuery.refetch();
    if (listingsQuery.isError) void listingsQuery.refetch();
  };

  const countStatuses = (statuses: readonly string[]) =>
    rows.filter((r) => statuses.includes(r.listing.status)).length;
  const total = rows.length;
  const complete = countStatuses(["LIVE", "APPROVED"]);
  const inProgress = countStatuses(["IN_PROGRESS", "RETURNED_TO_AGENT"]);
  const newListings = countStatuses(["PENDING_APPROVAL", "READY_FOR_APPROVAL", "DRAFT"]);

  return (
    <TooltipProvider>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("agent.properties.title")}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{t("agent.properties.subtitle")}</p>
        </div>

        {/* Summary bar */}
        {!isLoading && !loadFailed && (
          <Card>
            <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
              <span className="font-semibold text-foreground">
                {t("agent.properties.propertiesCount", { count: total })}
              </span>
              <span className="text-muted-foreground">
                <span className="font-medium text-emerald-600">{complete}</span>{" "}
                {t("agent.properties.completeListings")}
              </span>
              <span className="text-muted-foreground">
                <span className="font-medium text-amber-600">{inProgress}</span>{" "}
                {t("agent.properties.listingInProgress", { count: inProgress })}
              </span>
              <span className="text-muted-foreground">
                <span className="font-medium text-indigo-600">{newListings}</span>{" "}
                {t("agent.properties.newListings", { count: newListings })}
              </span>
            </CardContent>
          </Card>
        )}

        {/* Filter bar */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder={t("agent.properties.searchPlaceholder")}
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="md:w-[220px]">
                  <SelectValue placeholder={t("agent.properties.statusPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("agent.properties.allStatuses")}</SelectItem>
                  <SelectItem value="RETURNED_TO_AGENT">
                    {t("listing.status.RETURNED_TO_AGENT")}
                  </SelectItem>
                  <SelectItem value="IN_PROGRESS">{t("listing.status.IN_PROGRESS")}</SelectItem>
                  <SelectItem value="READY_FOR_APPROVAL">
                    {t("listing.status.READY_FOR_APPROVAL")}
                  </SelectItem>
                  <SelectItem value="PENDING_APPROVAL">
                    {t("listing.status.PENDING_APPROVAL")}
                  </SelectItem>
                  <SelectItem value="LIVE">{t("listing.status.LIVE")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Table */}
        <Card>
          <CardContent className="p-0">
            {loadFailed ? (
              <div className="p-6">
                <QueryErrorState onRetry={retry} />
              </div>
            ) : isLoading ? (
              <TableSkeleton columns={7} />
            ) : rows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Building2}
                  title={t("agent.properties.emptyTitle")}
                  description={t("agent.properties.emptyDesc")}
                />
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Filter}
                  title={t("agent.properties.noResultsTitle")}
                  description={t("agent.properties.noResultsDesc")}
                />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("agent.properties.colProperty")}</TableHead>
                    <TableHead>{t("agent.properties.colOwner")}</TableHead>
                    <TableHead>{t("agent.properties.colCity")}</TableHead>
                    <TableHead>{t("agent.properties.colListingStatus")}</TableHead>
                    <TableHead className="w-[180px]">
                      {t("agent.properties.colChecklist")}
                    </TableHead>
                    <TableHead>{t("agent.properties.colLastActivity")}</TableHead>
                    <TableHead className="text-right">{t("common.actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((r) => {
                    const needsAttention = r.listing.status === "RETURNED_TO_AGENT";
                    const checklist = agentChecklistProgress(r.listing, checklistById);
                    return (
                      <TableRow
                        key={r.property.id}
                        className={cn(
                          needsAttention &&
                            "bg-orange-50/60 hover:bg-orange-100/60 dark:bg-orange-950/20 dark:hover:bg-orange-950/30",
                        )}
                      >
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <img
                              src={r.property.thumbnail_url}
                              alt={r.property.name}
                              className="h-10 w-14 rounded object-cover"
                              loading="lazy"
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-foreground truncate">
                                {r.property.name}
                              </div>
                              {needsAttention && (
                                <Badge
                                  variant="outline"
                                  className="mt-1 border-orange-300 dark:border-orange-700 bg-orange-100 text-orange-800 dark:text-orange-200 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                                >
                                  <AlertTriangle className="h-3 w-3" />
                                  {t("agent.properties.needsAttention")}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {r.ownerName ?? "—"}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {r.property.city}
                        </TableCell>
                        <TableCell>
                          <ListingStatusBadge status={r.listing.status} />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Progress value={checklist ?? 0} className="w-24" />
                            <span
                              className={cn(
                                "text-xs tabular-nums",
                                checklist === 100
                                  ? "font-medium text-emerald-600"
                                  : "text-muted-foreground",
                              )}
                            >
                              {checklist === null ? "—" : `${checklist}%`}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums text-sm text-muted-foreground">
                          {formatDate(r.lastActivity, i18n.language)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            {r.listing.status === "PENDING_APPROVAL" ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span>
                                    <Button size="sm" disabled>
                                      <Pencil className="h-3.5 w-3.5" />
                                      {t("agent.properties.editListing")}
                                    </Button>
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  {t("agent.properties.waitingApproval")}
                                </TooltipContent>
                              </Tooltip>
                            ) : (
                              <Button
                                size="sm"
                                onClick={() =>
                                  navigate({
                                    to: "/listings/$id/edit",
                                    params: { id: r.listing.id },
                                  })
                                }
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                {t("agent.properties.editListing")}
                              </Button>
                            )}
                            <Button size="sm" variant="ghost" onClick={() => setContactTarget(r)}>
                              <MessageSquare className="h-3.5 w-3.5" />
                              {t("agent.properties.contactOwner")}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <ContactOwnerDialog
          target={contactTarget}
          onOpenChange={(open) => !open && setContactTarget(null)}
        />
      </div>
    </TooltipProvider>
  );
}

interface ContactOwnerDialogProps {
  /** The row whose property the message is about (owner name from its listing). */
  target: AgentPropertyRow | null;
  onOpenChange: (open: boolean) => void;
}

function ContactOwnerDialog({ target, onOpenChange }: ContactOwnerDialogProps) {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const [message, setMessage] = useState("");
  const startThread = useStartThread();

  const handleSend = () => {
    if (!target || !message.trim()) return;
    // The API resolves the recipient: the property's owner.
    startThread.mutate(
      { propertyId: target.property.id, body: message.trim() },
      {
        onSuccess: (thread) => {
          toast.success(t("agent.properties.contact.sent"), {
            description: t("agent.properties.contact.sentDesc", {
              // The recipient the API resolved.
              owner:
                counterpart(thread, currentUser.id)?.name ??
                target.ownerName ??
                t("agent.editor.general.unknownOwner"),
              property: target.property.name,
            }),
          });
          setMessage("");
          onOpenChange(false);
        },
        onError: (err) => toast.error(startThreadErrorMessage(err, t, "messages.noRecipientOwner")),
      },
    );
  };

  return (
    <Dialog
      open={!!target}
      onOpenChange={(open) => {
        // Stay open while sending, so the result always lands on the dialog it belongs to.
        if (startThread.isPending) return;
        if (!open) setMessage("");
        onOpenChange(open);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("agent.properties.contact.title")}</DialogTitle>
        </DialogHeader>
        {target && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t("agent.properties.contact.sendTo")}{" "}
              <span className="font-medium text-foreground">
                {target.ownerName ?? t("agent.editor.general.unknownOwner")}
              </span>{" "}
              {t("agent.properties.contact.about")}{" "}
              <span className="font-medium text-foreground">{target.property.name}</span>.
            </p>

            <div className="space-y-2">
              <Label htmlFor="owner-message">{t("agent.properties.contact.messageLabel")}</Label>
              <Textarea
                id="owner-message"
                rows={5}
                maxLength={4000}
                placeholder={t("agent.properties.contact.messagePlaceholder")}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={startThread.isPending}
          >
            {t("common.cancel")}
          </Button>
          <Button onClick={handleSend} disabled={!message.trim() || startThread.isPending}>
            <Send className="h-4 w-4" />
            {t("common.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

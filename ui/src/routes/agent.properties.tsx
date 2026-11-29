import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { AlertTriangle, Filter, Pencil, Search, Send, MessageSquare } from "lucide-react";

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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

import { ListingStatusBadge } from "@/components/listings/listing-status-badge";

import { useAuth } from "@/lib/auth-context";
import { counterpart } from "@/lib/message-display";
import { startThreadErrorMessage } from "@/lib/mutation-errors";
import { cn } from "@/lib/utils";
import { useStartThread } from "@/hooks/queries/use-messages";
import {
  listings,
  properties,
  users,
  type Listing,
  type ListingStatus,
  type Property,
  type User,
} from "@/data/mockData";

export const Route = createFileRoute("/agent/properties")({
  component: AgentPropertiesPage,
});

// Last activity per property (mock)
const LAST_ACTIVITY: Record<string, string> = {
  "prop-1": "2025-05-14",
  "prop-2": "2025-05-13",
  "prop-3": "2025-05-15",
  "prop-4": "2025-05-09",
};

const CHECKLIST_PROGRESS: Record<string, number> = {
  "list-1": 100,
  "list-2": 100,
  "list-3": 60,
  "list-4": 45,
  "list-5": 100,
  "list-6": 100,
};

// Sort priority: RETURNED first, IN_PROGRESS next, rest after
const STATUS_PRIORITY: Record<string, number> = {
  RETURNED_TO_AGENT: 0,
  IN_PROGRESS: 1,
  READY_FOR_APPROVAL: 2,
  PENDING_APPROVAL: 3,
  LIVE: 4,
  APPROVED: 5,
  DRAFT: 6,
  SUSPENDED: 7,
  ARCHIVED: 8,
};

interface Row {
  property: Property;
  owner: User | undefined;
  listing: Listing | undefined;
  checklist: number;
  lastActivity: string;
}

function formatDateRo(d: string) {
  const [y, m, day] = d.split("-");
  return `${day}.${m}.${y}`;
}

function AgentPropertiesPage() {
  const { t } = useTranslation();
  const { role } = useAuth();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [contactProp, setContactProp] = useState<Property | null>(null);

  // Mock: show 4 properties from both organizations
  const rows = useMemo<Row[]>(() => {
    const propIds = ["prop-1", "prop-2", "prop-3", "prop-4"];
    return propIds
      .map((pid) => {
        const property = properties.find((p) => p.id === pid)!;
        const listing = listings.find((l) => l.property_id === pid);
        return {
          property,
          owner: users.find((u) => u.id === property.owner_id),
          listing,
          checklist: listing ? (CHECKLIST_PROGRESS[listing.id] ?? 0) : 0,
          lastActivity: LAST_ACTIVITY[pid] ?? "2025-05-10",
        };
      })
      .sort((a, b) => {
        const pa = STATUS_PRIORITY[a.listing?.status ?? "DRAFT"] ?? 99;
        const pb = STATUS_PRIORITY[b.listing?.status ?? "DRAFT"] ?? 99;
        return pa - pb;
      });
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (
        q &&
        !r.property.name.toLowerCase().includes(q) &&
        !(r.owner?.name.toLowerCase().includes(q) ?? false) &&
        !r.property.city.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (statusFilter !== "all" && r.listing?.status !== statusFilter) {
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

  const total = rows.length;
  const complete = rows.filter(
    (r) => r.listing?.status === "LIVE" || r.listing?.status === "APPROVED",
  ).length;
  const inProgress = rows.filter(
    (r) => r.listing?.status === "IN_PROGRESS" || r.listing?.status === "RETURNED_TO_AGENT",
  ).length;
  const newListings = rows.filter(
    (r) =>
      r.listing?.status === "PENDING_APPROVAL" ||
      r.listing?.status === "READY_FOR_APPROVAL" ||
      r.listing?.status === "DRAFT",
  ).length;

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
            {filtered.length === 0 ? (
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
                    const needsAttention = r.listing?.status === "RETURNED_TO_AGENT";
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
                          {r.owner?.name ?? "—"}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {r.property.city}
                        </TableCell>
                        <TableCell>
                          {r.listing ? (
                            <ListingStatusBadge status={r.listing.status} />
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {t("agent.properties.noListing")}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Progress value={r.checklist} className="w-24" />
                            <span
                              className={cn(
                                "text-xs tabular-nums",
                                r.checklist === 100
                                  ? "font-medium text-emerald-600"
                                  : "text-muted-foreground",
                              )}
                            >
                              {r.checklist}%
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums text-sm text-muted-foreground">
                          {formatDateRo(r.lastActivity)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            {r.listing?.status === "PENDING_APPROVAL" ? (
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
                                disabled={!r.listing}
                                onClick={() =>
                                  r.listing &&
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
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setContactProp(r.property)}
                            >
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
          property={contactProp}
          onOpenChange={(open) => !open && setContactProp(null)}
        />
      </div>
    </TooltipProvider>
  );
}

interface ContactOwnerDialogProps {
  property: Property | null;
  onOpenChange: (open: boolean) => void;
}

function ContactOwnerDialog({ property, onOpenChange }: ContactOwnerDialogProps) {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const [message, setMessage] = useState("");
  const startThread = useStartThread();
  const owner = property ? users.find((u) => u.id === property.owner_id) : null;

  const handleSend = () => {
    if (!property || !message.trim()) return;
    // The API resolves the recipient: the property's owner.
    startThread.mutate(
      { propertyId: property.id, body: message.trim() },
      {
        onSuccess: (thread) => {
          toast.success(t("agent.properties.contact.sent"), {
            description: t("agent.properties.contact.sentDesc", {
              // The recipient the API resolved (the mock `owner` lookup misses real-mode users).
              owner:
                counterpart(thread, currentUser.id)?.name ?? t("agent.editor.general.unknownOwner"),
              property: property.name,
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
      open={!!property}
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
        {property && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t("agent.properties.contact.sendTo")}{" "}
              <span className="font-medium text-foreground">
                {owner?.name ?? t("agent.editor.general.unknownOwner")}
              </span>{" "}
              {t("agent.properties.contact.about")}{" "}
              <span className="font-medium text-foreground">{property.name}</span>.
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

// avoid unused import warnings for status type
export type _StatusType = ListingStatus;

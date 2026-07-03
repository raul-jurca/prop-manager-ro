import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import { listings, properties, users, type Listing, type ListingStatus } from "@/data/mockData";
import {
  AlertCircle,
  CheckCircle2,
  Globe2,
  Eye,
  PartyPopper,
  Inbox,
  Check,
  X,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Clock,
  TrendingUp,
  RotateCcw,
  Ban,
  DollarSign,
  Activity,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiSkeletons, TableSkeleton } from "@/components/ui/loading-skeletons";

function getProperty(propertyId: string) {
  return properties.find((p) => p.id === propertyId);
}
function getUser(userId: string) {
  return users.find((u) => u.id === userId);
}

export function PublishingManagerDashboard() {
  const { t } = useTranslation();
  const { isLoading } = useAuth();
  // bump to force re-render after mutating the shared mock array
  const [, bump] = useState(0);
  const rerender = () => bump((n) => n + 1);

  const [returnTarget, setReturnTarget] = useState<Listing | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [previewTarget, setPreviewTarget] = useState<Listing | null>(null);
  const [approvedToday, setApprovedToday] = useState(5);
  const [publishedCount, setPublishedCount] = useState(12);
  const [suspendTarget, setSuspendTarget] = useState<Listing | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [priceTarget, setPriceTarget] = useState<Listing | null>(null);
  const [overridePrice, setOverridePrice] = useState("");
  const [archivedOpen, setArchivedOpen] = useState(true);

  // Mock OTA sync status keyed by listing id
  const otaStatus: Record<
    string,
    { airbnb: boolean; booking: boolean; vrbo: boolean; lastSync: string }
  > = {
    "list-1": { airbnb: true, booking: true, vrbo: false, lastSync: "12 min ago" },
  };

  // Mock suspension metadata
  const suspensionInfo: Record<string, { reason: string; date: string }> = {
    "list-6": { reason: "Owner request — extensive renovation", date: "2025-03-01" },
  };

  // Mock recent activity timeline (last 10)
  const recentActivity: Array<{
    id: string;
    type: "approved" | "returned" | "published" | "suspended";
    text: string;
    when: string;
    listingId?: string;
  }> = [
    {
      id: "a1",
      type: "approved",
      text: t("manager.dashboard.activity.approved", { title: "Vila Oana" }),
      when: t("manager.dashboard.when.twoHoursAgo"),
      listingId: "list-1",
    },
    {
      id: "a2",
      type: "published",
      text: t("manager.dashboard.activity.published", { title: "Vila Oana" }),
      when: t("manager.dashboard.when.twoHoursAgo"),
      listingId: "list-1",
    },
    {
      id: "a3",
      type: "returned",
      text: t("manager.dashboard.activity.returned", { title: "Traditional House Sibiu" }),
      when: t("manager.dashboard.when.fiveHoursAgo"),
      listingId: "list-4",
    },
    {
      id: "a4",
      type: "approved",
      text: t("manager.dashboard.activity.approved", { title: "Apartament Lipscani" }),
      when: t("manager.dashboard.when.yesterday1642"),
      listingId: "list-6",
    },
    {
      id: "a5",
      type: "suspended",
      text: t("manager.dashboard.activity.suspended", { title: "Apartament Lipscani" }),
      when: t("manager.dashboard.when.yesterday1710"),
      listingId: "list-6",
    },
    {
      id: "a6",
      type: "approved",
      text: t("manager.dashboard.activity.approved", { title: "Studio modern Herăstrău" }),
      when: t("manager.dashboard.when.yesterday1108"),
      listingId: "list-3",
    },
    {
      id: "a7",
      type: "published",
      text: t("manager.dashboard.activity.publishedOn", {
        title: "Apartament boutique",
        platform: "Booking",
      }),
      when: t("manager.dashboard.when.twoDaysAgo"),
      listingId: "list-2",
    },
    {
      id: "a8",
      type: "returned",
      text: t("manager.dashboard.activity.returned", { title: "Vila Oana - winter package" }),
      when: t("manager.dashboard.when.twoDaysAgo"),
      listingId: "list-5",
    },
    {
      id: "a9",
      type: "approved",
      text: t("manager.dashboard.activity.approved", { title: "Vila Oana - winter package" }),
      when: t("manager.dashboard.when.threeDaysAgo"),
      listingId: "list-5",
    },
    {
      id: "a10",
      type: "published",
      text: t("manager.dashboard.activity.publishedOn", {
        title: "Studio modern",
        platform: "Airbnb",
      }),
      when: t("manager.dashboard.when.threeDaysAgo"),
      listingId: "list-3",
    },
  ];

  // Mock weekly stats
  const weeklyStats = {
    approved: 8,
    returned: 2,
    published: 6,
    avgApprovalHours: 4.2,
  };

  const updateStatus = (id: string, status: ListingStatus) => {
    const l = listings.find((x) => x.id === id);
    if (!l) return;
    l.status = status;
    l.updated_at = new Date().toISOString().slice(0, 10);
    rerender();
  };

  const queue = useMemo(
    () =>
      listings.filter((l) => l.status === "PENDING_APPROVAL" || l.status === "READY_FOR_APPROVAL"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listings.length, returnTarget, previewTarget, approvedToday],
  );

  const readyToPublish = useMemo(
    () => listings.filter((l) => l.status === "APPROVED"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listings.length, approvedToday, publishedCount],
  );

  const handleApprove = (l: Listing) => {
    updateStatus(l.id, "APPROVED");
    setApprovedToday((n) => n + 1);
  };

  const handleConfirmReturn = () => {
    if (!returnTarget || returnReason.trim().length < 20) return;
    const l = listings.find((x) => x.id === returnTarget.id);
    if (!l) return;
    l.status = "RETURNED_TO_AGENT";
    l.return_reason = returnReason.trim();
    l.updated_at = new Date().toISOString().slice(0, 10);
    setReturnTarget(null);
    setReturnReason("");
    rerender();
    toast.success(t("manager.dashboard.returnedToast"));
  };

  const handlePublish = (l: Listing) => {
    updateStatus(l.id, "LIVE");
    setPublishedCount((n) => n + 1);
  };

  // Pending count uses the actual queue length but minimum 3 for visual mock
  const pendingCount = Math.max(queue.length, 0);

  const liveListings = useMemo(
    () => listings.filter((l) => l.status === "LIVE"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listings.length, publishedCount],
  );

  const suspendedListings = useMemo(
    () => listings.filter((l) => l.status === "SUSPENDED" || l.status === "ARCHIVED"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listings.length, publishedCount, suspendTarget],
  );

  const handleConfirmSuspend = () => {
    if (!suspendTarget || suspendReason.trim().length < 10) return;
    const l = listings.find((x) => x.id === suspendTarget.id);
    if (!l) return;
    l.status = "SUSPENDED";
    l.updated_at = new Date().toISOString().slice(0, 10);
    suspensionInfo[l.id] = {
      reason: suspendReason.trim(),
      date: l.updated_at,
    };
    setSuspendTarget(null);
    setSuspendReason("");
    rerender();
    toast.success(t("manager.dashboard.suspendedToast"));
  };

  const handleReactivate = (l: Listing) => {
    const target = listings.find((x) => x.id === l.id);
    if (!target) return;
    target.status = "LIVE";
    target.updated_at = new Date().toISOString().slice(0, 10);
    rerender();
    toast.success(t("manager.dashboard.reactivatedToast", { title: target.title }));
  };

  const handleConfirmOverridePrice = () => {
    if (!priceTarget || !overridePrice) return;
    toast.success(
      t("manager.dashboard.overrideAppliedToast", {
        title: priceTarget.title,
        price: overridePrice,
      }),
    );
    setPriceTarget(null);
    setOverridePrice("");
  };

  const activityIconClass: Record<(typeof recentActivity)[number]["type"], string> = {
    approved: "bg-green-500",
    returned: "bg-orange-500",
    published: "bg-blue-500",
    suspended: "bg-red-500",
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("manager.dashboard.title")}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">{t("manager.dashboard.subtitle")}</p>
        </div>
        <Badge variant="outline">{t("manager.dashboard.mockup")}</Badge>
      </div>

      {/* KPI cards */}
      {isLoading ? (
        <KpiSkeletons count={3} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card className="border-orange-200 dark:border-orange-800 bg-orange-50/40">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-orange-900">
                {t("manager.dashboard.kpiToApprove")}
              </CardTitle>
              <AlertCircle className="h-4 w-4 text-orange-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-orange-900">{pendingCount}</div>
              <p className="text-xs text-orange-700/80 mt-1">
                {t("manager.dashboard.kpiToApproveHint")}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("manager.dashboard.kpiApprovedToday")}
              </CardTitle>
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">{approvedToday}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {t("manager.dashboard.kpiApprovedTodayHint")}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("manager.dashboard.kpiPublishedOta")}
              </CardTitle>
              <Globe2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">{publishedCount}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {t("manager.dashboard.kpiPublishedOtaHint")}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Recent activity timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Activity className="h-4 w-4 text-muted-foreground" />
            {t("manager.dashboard.recentActivity")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="relative ml-2 space-y-3 border-l border-border pl-4">
            {recentActivity.map((a) => (
              <li key={a.id} className="relative">
                <span
                  className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-background ${activityIconClass[a.type]}`}
                />
                <div className="text-sm text-foreground">
                  {a.listingId ? (
                    <Link
                      to="/listings/$id/edit"
                      params={{ id: a.listingId }}
                      className="hover:underline"
                    >
                      {a.text}
                    </Link>
                  ) : (
                    a.text
                  )}
                  <span className="text-muted-foreground"> · {a.when}</span>
                </div>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      {/* Approval queue */}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("manager.dashboard.approvalQueue")}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <TableSkeleton columns={5} rows={5} />
          ) : queue.length === 0 ? (
            <EmptyState
              icon={PartyPopper}
              tone="success"
              title={t("manager.dashboard.emptyQueueTitle")}
              description={t("manager.dashboard.emptyQueueDesc")}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("manager.dashboard.colListing")}</TableHead>
                  <TableHead>{t("manager.dashboard.colAgent")}</TableHead>
                  <TableHead>{t("manager.dashboard.colOwner")}</TableHead>
                  <TableHead>{t("manager.dashboard.colSubmittedDate")}</TableHead>
                  <TableHead className="text-right">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {queue.map((l) => {
                  const prop = getProperty(l.property_id);
                  const agent = getUser(l.assigned_agent_id);
                  const owner = prop ? getUser(prop.owner_id) : undefined;
                  return (
                    <TableRow key={l.id}>
                      <TableCell>
                        <div className="font-medium text-foreground">{l.title}</div>
                        <div className="mt-1 flex items-center gap-2">
                          <ListingStatusBadge status={l.status} />
                          {prop && (
                            <span className="text-xs text-muted-foreground">{prop.city}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{agent?.name ?? "—"}</TableCell>
                      <TableCell className="text-sm">{owner?.name ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {l.updated_at}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            className="bg-green-600 hover:bg-green-700 text-white"
                            onClick={() => handleApprove(l)}
                          >
                            {t("manager.dashboard.approve")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-50 hover:text-orange-800"
                            onClick={() => {
                              setReturnTarget(l);
                              setReturnReason("");
                            }}
                          >
                            {t("manager.dashboard.return")}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setPreviewTarget(l)}>
                            <Eye className="h-4 w-4 mr-1" />
                            {t("manager.dashboard.viewDetails")}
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

      {/* Approved – ready to publish */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("manager.dashboard.readyTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <TableSkeleton columns={5} rows={5} />
          ) : readyToPublish.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title={t("manager.dashboard.emptyReadyTitle")}
              description={t("manager.dashboard.emptyReadyDesc")}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("manager.dashboard.colListing")}</TableHead>
                  <TableHead>{t("manager.dashboard.colAgent")}</TableHead>
                  <TableHead>{t("manager.dashboard.colOwner")}</TableHead>
                  <TableHead>{t("manager.dashboard.colApprovedOn")}</TableHead>
                  <TableHead className="text-right">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {readyToPublish.map((l) => {
                  const prop = getProperty(l.property_id);
                  const agent = getUser(l.assigned_agent_id);
                  const owner = prop ? getUser(prop.owner_id) : undefined;
                  return (
                    <TableRow key={l.id}>
                      <TableCell>
                        <div className="font-medium text-foreground">{l.title}</div>
                        <div className="mt-1">
                          <ListingStatusBadge status={l.status} />
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{agent?.name ?? "—"}</TableCell>
                      <TableCell className="text-sm">{owner?.name ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {l.updated_at}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end">
                          <Button
                            size="sm"
                            className="bg-green-600 hover:bg-green-700 text-white"
                            onClick={() => handlePublish(l)}
                          >
                            <Globe2 className="h-4 w-4 mr-1" />
                            {t("manager.dashboard.publishOta")}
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

      {/* Live listings monitoring */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-muted-foreground" />
            {t("manager.dashboard.liveTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {liveListings.length === 0 ? (
            <EmptyState
              icon={Globe2}
              title={t("manager.dashboard.emptyLiveTitle")}
              description={t("manager.dashboard.emptyLiveDesc")}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("manager.dashboard.colListing")}</TableHead>
                  <TableHead>{t("manager.dashboard.colOwner")}</TableHead>
                  <TableHead className="text-center">{t("manager.dashboard.colAirbnb")}</TableHead>
                  <TableHead className="text-center">{t("manager.dashboard.colBooking")}</TableHead>
                  <TableHead className="text-center">{t("manager.dashboard.colVrbo")}</TableHead>
                  <TableHead>{t("manager.dashboard.colLastSync")}</TableHead>
                  <TableHead className="text-right">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {liveListings.map((l) => {
                  const prop = getProperty(l.property_id);
                  const owner = prop ? getUser(prop.owner_id) : undefined;
                  const ota = otaStatus[l.id] ?? {
                    airbnb: l.ota_platforms.includes("Airbnb"),
                    booking: l.ota_platforms.includes("Booking"),
                    vrbo: l.ota_platforms.includes("Vrbo"),
                    lastSync: "—",
                  };
                  const renderCheck = (ok: boolean) =>
                    ok ? (
                      <Check className="h-4 w-4 text-green-600 dark:text-green-300 inline" />
                    ) : (
                      <X className="h-4 w-4 text-red-500 inline" />
                    );
                  return (
                    <TableRow key={l.id}>
                      <TableCell className="font-medium text-foreground">{l.title}</TableCell>
                      <TableCell className="text-sm">{owner?.name ?? "—"}</TableCell>
                      <TableCell className="text-center">{renderCheck(ota.airbnb)}</TableCell>
                      <TableCell className="text-center">{renderCheck(ota.booking)}</TableCell>
                      <TableCell className="text-center">{renderCheck(ota.vrbo)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {ota.lastSync}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50"
                            onClick={() => {
                              setSuspendTarget(l);
                              setSuspendReason("");
                            }}
                          >
                            <Ban className="h-3.5 w-3.5 mr-1" />
                            {t("manager.dashboard.suspend")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setPriceTarget(l);
                              setOverridePrice("");
                            }}
                          >
                            <DollarSign className="h-3.5 w-3.5 mr-1" />
                            {t("manager.dashboard.overridePrice")}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => toast.info(`Mock: open ${l.title} on OTA`)}
                          >
                            <ExternalLink className="h-3.5 w-3.5 mr-1" />
                            {t("manager.dashboard.viewOnOta")}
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

      {/* Weekly stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("manager.dashboard.weeklyApproved")}
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">{weeklyStats.approved}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("manager.dashboard.weeklyReturned")}
            </CardTitle>
            <RotateCcw className="h-4 w-4 text-orange-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">{weeklyStats.returned}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("manager.dashboard.weeklyPublished")}
            </CardTitle>
            <Globe2 className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">{weeklyStats.published}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("manager.dashboard.weeklyAvgApproval")}
            </CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">
              {t("manager.dashboard.hrsValue", { value: weeklyStats.avgApprovalHours })}
            </div>
            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
              <TrendingUp className="h-3 w-3" />
              {t("manager.dashboard.vsLastWeek", { value: 5.1 })}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Suspended / Archived */}
      <Card>
        <Collapsible open={archivedOpen} onOpenChange={setArchivedOpen}>
          <CollapsibleTrigger asChild>
            <CardHeader className="cursor-pointer">
              <CardTitle className="text-base flex items-center gap-2">
                {archivedOpen ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                {t("manager.dashboard.suspendedTitle")}
                <Badge variant="outline" className="ml-2">
                  {suspendedListings.length}
                </Badge>
              </CardTitle>
            </CardHeader>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent>
              {suspendedListings.length === 0 ? (
                <EmptyState
                  icon={Inbox}
                  title={t("manager.dashboard.emptySuspendedTitle")}
                  description={t("manager.dashboard.emptySuspendedDesc")}
                />
              ) : (
                <div className="space-y-3">
                  {suspendedListings.map((l) => {
                    const info = suspensionInfo[l.id];
                    return (
                      <div
                        key={l.id}
                        className="flex items-start justify-between gap-4 rounded-md border border-border p-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-foreground">{l.title}</span>
                            <ListingStatusBadge status={l.status} />
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {info?.date ?? l.updated_at} ·{" "}
                            {info?.reason ?? t("manager.dashboard.noReason")}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-green-300 dark:border-green-700 text-green-700 dark:text-green-300 hover:bg-green-50"
                          onClick={() => handleReactivate(l)}
                        >
                          <RotateCcw className="h-3.5 w-3.5 mr-1" />
                          {t("manager.dashboard.reactivate")}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Return reason dialog */}

      <Dialog
        open={returnTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setReturnTarget(null);
            setReturnReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("manager.dashboard.returnTitle")}</DialogTitle>
            <DialogDescription>{returnTarget?.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="return-reason">
              {t("manager.dashboard.returnReason")} <span className="text-red-600">*</span>
            </Label>
            <Textarea
              id="return-reason"
              placeholder={t("manager.dashboard.returnPlaceholder")}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              rows={5}
            />
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">
                {t("manager.dashboard.minChars", { count: 20 })}
              </span>
              <span className={returnReason.trim().length < 20 ? "text-red-600" : "text-green-600"}>
                {returnReason.trim().length} / 20
              </span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReturnTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-700 text-white"
              disabled={returnReason.trim().length < 20}
              onClick={handleConfirmReturn}
            >
              {t("manager.dashboard.return")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Preview dialog */}
      <Dialog
        open={previewTarget !== null}
        onOpenChange={(open) => !open && setPreviewTarget(null)}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("manager.dashboard.previewTitle")}</DialogTitle>
            <DialogDescription>{t("manager.dashboard.previewSubtitle")}</DialogDescription>
          </DialogHeader>
          {previewTarget &&
            (() => {
              const prop = getProperty(previewTarget.property_id);
              const agent = getUser(previewTarget.assigned_agent_id);
              const owner = prop ? getUser(prop.owner_id) : undefined;
              return (
                <div className="space-y-4">
                  {prop && (
                    <img
                      src={prop.thumbnail_url}
                      alt={prop.name}
                      className="w-full h-48 object-cover rounded-md"
                    />
                  )}
                  <div>
                    <h3 className="font-semibold text-foreground">{previewTarget.title}</h3>
                    <div className="mt-2">
                      <ListingStatusBadge status={previewTarget.status} />
                    </div>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">{t("manager.dashboard.property")}</dt>
                      <dd className="text-foreground">{prop?.name ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("manager.dashboard.address")}</dt>
                      <dd className="text-foreground">
                        {prop ? `${prop.address}, ${prop.city}` : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("manager.dashboard.type")}</dt>
                      <dd className="text-foreground">{prop?.property_type ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("manager.dashboard.capacity")}</dt>
                      <dd className="text-foreground">
                        {prop?.max_guests
                          ? t("manager.dashboard.guestsCount", { count: prop.max_guests })
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("manager.dashboard.colAgent")}</dt>
                      <dd className="text-foreground">{agent?.name ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("manager.dashboard.colOwner")}</dt>
                      <dd className="text-foreground">{owner?.name ?? "—"}</dd>
                    </div>
                  </dl>
                </div>
              );
            })()}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewTarget(null)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suspend dialog */}
      <Dialog
        open={suspendTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSuspendTarget(null);
            setSuspendReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("manager.dashboard.suspendTitle")}</DialogTitle>
            <DialogDescription>{suspendTarget?.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="suspend-reason">
              {t("manager.dashboard.suspendReason")} <span className="text-red-600">*</span>
            </Label>
            <Textarea
              id="suspend-reason"
              placeholder={t("manager.dashboard.suspendPlaceholder")}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              rows={4}
            />
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">
                {t("manager.dashboard.minChars", { count: 10 })}
              </span>
              <span
                className={suspendReason.trim().length < 10 ? "text-red-600" : "text-green-600"}
              >
                {suspendReason.trim().length} / 10
              </span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-700 text-white"
              disabled={suspendReason.trim().length < 10}
              onClick={handleConfirmSuspend}
            >
              {t("manager.dashboard.suspend")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Price override dialog */}
      <Dialog
        open={priceTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPriceTarget(null);
            setOverridePrice("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("manager.dashboard.overrideTitle")}</DialogTitle>
            <DialogDescription>{priceTarget?.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="override-price">{t("manager.dashboard.newPriceLabel")}</Label>
            <Input
              id="override-price"
              type="number"
              min={0}
              placeholder={t("manager.dashboard.newPricePlaceholder")}
              value={overridePrice}
              onChange={(e) => setOverridePrice(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t("manager.dashboard.overrideHint")}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPriceTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={!overridePrice || Number(overridePrice) <= 0}
              onClick={handleConfirmOverridePrice}
            >
              {t("manager.dashboard.applyOverride")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

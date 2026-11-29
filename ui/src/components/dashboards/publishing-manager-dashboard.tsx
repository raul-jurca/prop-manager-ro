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
import { USE_MOCKS } from "@/lib/use-mocks";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiSkeletons, TableSkeleton } from "@/components/ui/loading-skeletons";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { useListings } from "@/hooks/queries/use-listings";
import { useProperties } from "@/hooks/queries/use-properties";
import {
  useApprovalQueue,
  useApproveListing,
  usePublishListing,
  useReturnListing,
  useSuspendListing,
} from "@/hooks/queries/use-approvals";
import { RETURN_REASON_MIN, reviewActions, SUSPEND_REASON_MIN } from "@/lib/listing-review";
import { apiErrorMessage } from "@/lib/mutation-errors";
import { formatDate } from "@/lib/format-date";
import { useLanguage } from "@/hooks/use-language";
import {
  buildManagerSections,
  canReactivate,
  DEMO_SUSPENSION_INFO,
  localDateKey,
  type ManagerRow,
  type SuspensionInfo,
} from "@/lib/dashboard-rows";

/** Demo weekly stats (mock mode only — the API has no such report). */
const DEMO_WEEKLY_STATS = {
  approved: 8,
  returned: 2,
  published: 6,
  avgApprovalHours: 4.2,
  lastWeekAvgApprovalHours: 5.1,
};

/** Demo OTA sync status keyed by listing id (mock mode only). */
const DEMO_OTA_STATUS: Record<
  string,
  { airbnb: boolean; booking: boolean; vrbo: boolean; lastSyncMinutes: number | null }
> = {
  "list-1": { airbnb: true, booking: true, vrbo: false, lastSyncMinutes: 12 },
};

export function PublishingManagerDashboard() {
  const { t } = useTranslation();
  const { currentLanguage } = useLanguage();
  const { organization, currentUser, isLoading: authLoading } = useAuth();
  // The demo listings span both mock orgs (and the mock queue is not
  // org-scoped), so mock mode lists them all; real mode scopes to the org.
  const scopeOrgId = USE_MOCKS ? undefined : (organization?.id ?? currentUser.organization_id);
  const queueQuery = useApprovalQueue();
  const listingsQuery = useListings(scopeOrgId);
  const propertiesQuery = useProperties(scopeOrgId);
  const approve = useApproveListing();
  const returnListing = useReturnListing();
  const suspend = useSuspendListing();
  const publish = usePublishListing();

  const [returnTarget, setReturnTarget] = useState<ManagerRow | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [previewTarget, setPreviewTarget] = useState<ManagerRow | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<ManagerRow | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [priceTarget, setPriceTarget] = useState<ManagerRow | null>(null);
  const [overridePrice, setOverridePrice] = useState("");
  const [archivedOpen, setArchivedOpen] = useState(true);
  // The API returns no suspension reason: keep the ones entered in this session.
  const [suspensionInfo, setSuspensionInfo] = useState<SuspensionInfo>(
    USE_MOCKS ? DEMO_SUSPENSION_INFO : {},
  );
  const [reactivating, setReactivating] = useState(false);

  // Recomputed when the local day changes too, so "approved today" never compares to yesterday.
  const todayKey = localDateKey(new Date());
  const sections = useMemo(
    () => buildManagerSections(listingsQuery.data ?? [], queueQuery.data ?? [], new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- todayKey invalidates the memo at midnight
    [listingsQuery.data, queueQuery.data, todayKey],
  );
  const propertyById = useMemo(
    () => new Map((propertiesQuery.data ?? []).map((p) => [p.id, p])),
    [propertiesQuery.data],
  );
  const {
    queue,
    ready: readyToPublish,
    live: liveListings,
    suspended: suspendedListings,
  } = sections;

  const isLoading = authLoading || queueQuery.isPending || listingsQuery.isPending;
  const loadFailed = queueQuery.isError || listingsQuery.isError || propertiesQuery.isError;
  const retry = () => {
    void queueQuery.refetch();
    void listingsQuery.refetch();
    void propertiesQuery.refetch();
  };
  const busy =
    approve.isPending ||
    returnListing.isPending ||
    suspend.isPending ||
    publish.isPending ||
    reactivating;
  const toastError = (err: unknown) => toast.error(apiErrorMessage(err, t));

  // Mock recent activity timeline (demo only — there is no activity feed yet)
  const recentActivity: Array<{
    id: string;
    type: "approved" | "returned" | "published" | "suspended";
    text: string;
    when: string;
    listingId?: string;
  }> = USE_MOCKS
    ? [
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
      ]
    : [];

  const handleApprove = (row: ManagerRow) => {
    approve.mutate(row.id, { onError: toastError });
  };

  const handleConfirmReturn = () => {
    const reason = returnReason.trim();
    if (!returnTarget || reason.length < RETURN_REASON_MIN) return;
    returnListing.mutate(
      { id: returnTarget.id, reason },
      {
        onSuccess: () => {
          setReturnTarget(null);
          setReturnReason("");
          toast.success(t("manager.dashboard.returnedToast"));
        },
        onError: toastError,
      },
    );
  };

  const handlePublish = (row: ManagerRow) => {
    publish.mutate(row.id, { onError: toastError });
  };

  const handleConfirmSuspend = () => {
    const reason = suspendReason.trim();
    if (!suspendTarget || reason.length < SUSPEND_REASON_MIN) return;
    const id = suspendTarget.id;
    suspend.mutate(
      { id, reason },
      {
        onSuccess: () => {
          setSuspensionInfo((info) => ({
            ...info,
            [id]: { reason, date: localDateKey(new Date()) },
          }));
          setSuspendTarget(null);
          setSuspendReason("");
          toast.success(t("manager.dashboard.suspendedToast"));
        },
        onError: toastError,
      },
    );
  };

  /** `SUSPENDED → APPROVED → LIVE` — the only legal way back to live. */
  const handleReactivate = async (row: ManagerRow) => {
    setReactivating(true);
    try {
      await approve.mutateAsync(row.id);
    } catch (err) {
      toastError(err);
      setReactivating(false);
      return;
    }
    try {
      await publish.mutateAsync(row.id);
      setSuspensionInfo(({ [row.id]: _dropped, ...rest }) => rest);
      toast.success(t("manager.dashboard.reactivatedToast", { title: row.title }));
    } catch (err) {
      // Approved but not live: it now waits under "Approved — Ready to Publish".
      toast.error(t("manager.dashboard.reactivatePartial", { title: row.title }), {
        description: apiErrorMessage(err, t),
      });
    } finally {
      setReactivating(false);
    }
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
        {USE_MOCKS && <Badge variant="outline">{t("manager.dashboard.mockup")}</Badge>}
      </div>

      {loadFailed && <QueryErrorState onRetry={retry} />}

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
              <div className="text-2xl font-semibold text-orange-900">{queue.length}</div>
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
              <div className="text-2xl font-semibold text-foreground">{sections.approvedToday}</div>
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
              <div className="text-2xl font-semibold text-foreground">{sections.published}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {t("manager.dashboard.kpiPublishedOtaHint")}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Recent activity timeline (demo only) */}
      {recentActivity.length > 0 && (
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
      )}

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
                  const prop = propertyById.get(l.propertyId);
                  const actions = reviewActions(l.status);
                  return (
                    <TableRow key={l.id}>
                      <TableCell>
                        <div className="font-medium text-foreground">{l.title}</div>
                        <div className="mt-1 flex items-center gap-2">
                          <ListingStatusBadge status={l.status} />
                          {(prop?.city || l.city) && (
                            <span className="text-xs text-muted-foreground">
                              {prop?.city || l.city}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{l.agentName || "—"}</TableCell>
                      <TableCell className="text-sm">{l.ownerName || "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(l.updatedAt, currentLanguage)}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            className="bg-green-600 hover:bg-green-700 text-white"
                            disabled={busy || !actions.approve}
                            onClick={() => handleApprove(l)}
                          >
                            {t("manager.dashboard.approve")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-50 hover:text-orange-800"
                            disabled={busy || !actions.return}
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
                {readyToPublish.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell>
                      <div className="font-medium text-foreground">{l.title}</div>
                      <div className="mt-1">
                        <ListingStatusBadge status={l.status} />
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{l.agentName || "—"}</TableCell>
                    <TableCell className="text-sm">{l.ownerName || "—"}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatDate(l.updatedAt, currentLanguage)}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          className="bg-green-600 hover:bg-green-700 text-white"
                          disabled={busy}
                          onClick={() => handlePublish(l)}
                        >
                          <Globe2 className="h-4 w-4 mr-1" />
                          {t("manager.dashboard.publishOta")}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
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
          {isLoading ? (
            <TableSkeleton columns={7} rows={3} />
          ) : liveListings.length === 0 ? (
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
                  const platforms = new Set(l.otaPlatforms.map((p) => p.toLowerCase()));
                  const ota = (USE_MOCKS ? DEMO_OTA_STATUS[l.id] : undefined) ?? {
                    airbnb: platforms.has("airbnb"),
                    booking: platforms.has("booking"),
                    vrbo: platforms.has("vrbo"),
                    lastSyncMinutes: null,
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
                      <TableCell className="text-sm">{l.ownerName || "—"}</TableCell>
                      <TableCell className="text-center">{renderCheck(ota.airbnb)}</TableCell>
                      <TableCell className="text-center">{renderCheck(ota.booking)}</TableCell>
                      <TableCell className="text-center">{renderCheck(ota.vrbo)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {ota.lastSyncMinutes === null
                          ? "—"
                          : t("manager.dashboard.when.minutesAgo", {
                              count: ota.lastSyncMinutes,
                            })}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50"
                            disabled={busy}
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
                          <Button size="sm" variant="ghost" asChild>
                            <Link to="/manager/ota">
                              <ExternalLink className="h-3.5 w-3.5 mr-1" />
                              {t("manager.dashboard.viewOnOta")}
                            </Link>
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

      {/* Weekly stats (demo only) */}
      {USE_MOCKS && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("manager.dashboard.weeklyApproved")}
              </CardTitle>
              <CheckCircle2 className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold text-foreground">
                {DEMO_WEEKLY_STATS.approved}
              </div>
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
              <div className="text-2xl font-semibold text-foreground">
                {DEMO_WEEKLY_STATS.returned}
              </div>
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
              <div className="text-2xl font-semibold text-foreground">
                {DEMO_WEEKLY_STATS.published}
              </div>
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
                {t("manager.dashboard.hrsValue", { value: DEMO_WEEKLY_STATS.avgApprovalHours })}
              </div>
              <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                <TrendingUp className="h-3 w-3" />
                {t("manager.dashboard.vsLastWeek", {
                  value: DEMO_WEEKLY_STATS.lastWeekAvgApprovalHours,
                })}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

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
                  {isLoading ? "…" : suspendedListings.length}
                </Badge>
              </CardTitle>
            </CardHeader>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent>
              {isLoading ? (
                <TableSkeleton columns={2} rows={2} />
              ) : suspendedListings.length === 0 ? (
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
                            {formatDate(info?.date ?? l.updatedAt, currentLanguage)} ·{" "}
                            {info?.reason ?? t("manager.dashboard.noReason")}
                          </div>
                        </div>
                        {canReactivate(l) && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-green-300 dark:border-green-700 text-green-700 dark:text-green-300 hover:bg-green-50"
                            disabled={busy}
                            onClick={() => void handleReactivate(l)}
                          >
                            <RotateCcw className="h-3.5 w-3.5 mr-1" />
                            {t("manager.dashboard.reactivate")}
                          </Button>
                        )}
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
                {t("manager.dashboard.minChars", { count: RETURN_REASON_MIN })}
              </span>
              <span
                className={
                  returnReason.trim().length < RETURN_REASON_MIN ? "text-red-600" : "text-green-600"
                }
              >
                {returnReason.trim().length} / {RETURN_REASON_MIN}
              </span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReturnTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-700 text-white"
              disabled={returnReason.trim().length < RETURN_REASON_MIN || returnListing.isPending}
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
              const prop = propertyById.get(previewTarget.propertyId);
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
                      <dd className="text-foreground">{previewTarget.agentName || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t("manager.dashboard.colOwner")}</dt>
                      <dd className="text-foreground">{previewTarget.ownerName || "—"}</dd>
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
                {t("manager.dashboard.minChars", { count: SUSPEND_REASON_MIN })}
              </span>
              <span
                className={
                  suspendReason.trim().length < SUSPEND_REASON_MIN
                    ? "text-red-600"
                    : "text-green-600"
                }
              >
                {suspendReason.trim().length} / {SUSPEND_REASON_MIN}
              </span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-700 text-white"
              disabled={suspendReason.trim().length < SUSPEND_REASON_MIN || suspend.isPending}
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

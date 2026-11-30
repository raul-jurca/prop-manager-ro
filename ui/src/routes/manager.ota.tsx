import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, FlaskConical, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { formatTimeAgo } from "@/lib/time-ago";
import {
  buildOtaRows,
  canPush,
  isBookingConflict,
  latestSyncAt,
  OTA_ADAPTER_MODES,
  OTA_PLATFORMS,
  toCellState,
  type OtaCellState,
  type OtaRow,
} from "@/lib/ota-rows";
import { useListing, useListings } from "@/hooks/queries/use-listings";
import { useProperties } from "@/hooks/queries/use-properties";
import {
  useConnectOta,
  useDisconnectOta,
  useOtaAdapterInfo,
  useOtaChannels,
  useResyncOta,
} from "@/hooks/queries/use-ota";
import type { OtaChannel, OtaPlatform } from "@/types/ota.types";

export const Route = createFileRoute("/manager/ota")({
  component: OtaManagementPage,
});

const PLATFORM_LABELS: Record<OtaPlatform, string> = {
  Airbnb: "Airbnb",
  Booking: "Booking.com",
  VRBO: "Vrbo",
  Expedia: "Expedia",
};

const cellKey = (listingId: string, platform: OtaPlatform) => `${listingId}:${platform}`;

interface PendingToggle {
  listingId: string;
  platform: OtaPlatform;
  nextState: "on" | "off";
}

function OtaManagementPage() {
  const { t } = useTranslation();
  const { role } = useAuth();

  if (role !== "PUBLISHING_MANAGER") {
    return (
      <EmptyState
        title={t("common.accessRestricted")}
        description={t("manager.ota.accessRestricted")}
      />
    );
  }
  return <OtaManagement />;
}

function OtaManagement() {
  const { t } = useTranslation();
  const { organization } = useAuth();

  const listingsQuery = useListings(organization?.id);
  const propertiesQuery = useProperties(organization?.id);
  const channelsQuery = useOtaChannels();
  // Nothing shows while it loads or when it fails: the badge and mode are informational only.
  const adapterMode = useOtaAdapterInfo().data?.mode;
  const knownAdapterMode =
    adapterMode && OTA_ADAPTER_MODES.includes(adapterMode) ? adapterMode : null;
  const isSandbox = adapterMode === "sandbox";
  const connect = useConnectOta();
  const disconnect = useDisconnectOta();
  const resync = useResyncOta();

  /** Cells with a connect/disconnect/resync request in flight. */
  const [inFlight, setInFlight] = useState<ReadonlySet<string>>(() => new Set());
  const [syncingAll, setSyncingAll] = useState(false);
  const [pending, setPending] = useState<PendingToggle | null>(null);
  const [selectedListing, setSelectedListing] = useState<string>("");
  const [overrides, setOverrides] = useState<Record<string, Partial<Record<OtaPlatform, string>>>>(
    {},
  );

  const groups = channelsQuery.data;
  const rows = useMemo(
    () => buildOtaRows(listingsQuery.data ?? [], groups ?? []),
    [listingsQuery.data, groups],
  );
  const propertyNames = useMemo(
    () => new Map((propertiesQuery.data ?? []).map((p) => [p.id, p.name])),
    [propertiesQuery.data],
  );
  const lastSyncAt = useMemo(() => latestSyncAt(groups ?? []), [groups]);
  // Re-render every 30 s so the relative "Last sync" label stays current once polling stops.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const cellState = (row: OtaRow, platform: OtaPlatform): OtaCellState =>
    inFlight.has(cellKey(row.listingId, platform))
      ? "syncing"
      : toCellState(row.channels[platform]);

  const errorRows = useMemo(
    () =>
      rows.flatMap((r) =>
        OTA_PLATFORMS.flatMap((platform) => {
          const channel = r.channels[platform];
          return channel && toCellState(channel) === "error"
            ? [{ listingId: r.listingId, title: r.title, status: r.status, platform, channel }]
            : [];
        }),
      ),
    [rows],
  );

  const errorsByPlatform = useMemo(() => {
    const m = new Map<OtaPlatform, number>();
    errorRows.forEach((e) => m.set(e.platform, (m.get(e.platform) ?? 0) + 1));
    return m;
  }, [errorRows]);

  const selectedId = rows.some((r) => r.listingId === selectedListing)
    ? selectedListing
    : (rows[0]?.listingId ?? "");
  const selectedDetail = useListing(selectedId);
  const basePrice = selectedDetail.data?.pricing?.defaultPrice;

  if (listingsQuery.isPending || channelsQuery.isPending) return <OtaSkeleton />;
  // A failed background refetch (e.g. one OTA poll) keeps showing the cached data.
  if (!listingsQuery.data || !channelsQuery.data) {
    return (
      <QueryErrorState
        onRetry={() => {
          if (!listingsQuery.data) void listingsQuery.refetch();
          if (!channelsQuery.data) void channelsQuery.refetch();
        }}
      />
    );
  }

  const errorMessage = (err: unknown) =>
    err instanceof ApiError && err.message ? err.message : t("errors.tryAgain");

  /** Runs `action` with the cell shown as syncing until it settles. */
  const withCell = async (
    listingId: string,
    platform: OtaPlatform,
    action: () => Promise<unknown>,
  ) => {
    const key = cellKey(listingId, platform);
    setInFlight((prev) => new Set(prev).add(key));
    try {
      await action();
    } finally {
      setInFlight((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const handleSyncAll = async () => {
    const targets = syncTargets;
    setSyncingAll(true);
    const results = await Promise.allSettled(
      targets.map(({ listingId, platform }) =>
        withCell(listingId, platform, () => resync.mutateAsync({ listingId, platform })),
      ),
    );
    setSyncingAll(false);
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed.length > 0) {
      toast.error(
        t("manager.ota.syncPartialFailed", { failed: failed.length, total: targets.length }),
        { description: errorMessage(failed[0].reason) },
      );
      return;
    }
    toast.success(t("manager.ota.syncCompleteTitle"), {
      description: t("manager.ota.syncCompleteDesc"),
    });
  };

  const togglePlatform = (listingId: string, platform: OtaPlatform, state: OtaCellState) => {
    if (state === "syncing") return;
    // An error cell is a connected channel: clicking it offers to remove it (Retry re-pushes).
    setPending({ listingId, platform, nextState: state === "off" ? "on" : "off" });
  };

  const confirmToggle = () => {
    if (!pending) return;
    const { listingId, platform, nextState } = pending;
    setPending(null);
    const title = rows.find((r) => r.listingId === listingId)?.title;
    void withCell(listingId, platform, async () => {
      try {
        if (nextState === "on") {
          // Real credentials capture is a later step: the API takes an empty object.
          await connect.mutateAsync({ listingId, platform, credentials: {} });
        } else {
          await disconnect.mutateAsync({ listingId, platform });
        }
        toast.success(
          nextState === "on"
            ? t("manager.ota.publishedOnToast", { platform: PLATFORM_LABELS[platform] })
            : t("manager.ota.removedFromToast", { platform: PLATFORM_LABELS[platform] }),
          { description: title },
        );
      } catch (err) {
        toast.error(errorMessage(err));
      }
    });
  };

  const retrySync = (listingId: string, platform: OtaPlatform) => {
    void withCell(listingId, platform, async () => {
      try {
        await resync.mutateAsync({ listingId, platform });
        toast.success(t("manager.ota.syncSuccess"));
      } catch (err) {
        toast.error(errorMessage(err));
      }
    });
  };

  const overallStatus = (r: OtaRow) => {
    const vals = OTA_PLATFORMS.map((p) => cellState(r, p));
    if (vals.some((v) => v === "error"))
      return { label: t("manager.ota.statusErrors"), variant: "destructive" as const };
    if (vals.some((v) => v === "syncing"))
      return { label: t("manager.ota.statusSyncing"), variant: "secondary" as const };
    const onCount = vals.filter((v) => v === "on").length;
    if (onCount === 0)
      return { label: t("manager.ota.statusInactive"), variant: "outline" as const };
    return {
      label: t("manager.ota.statusLive", { on: onCount, total: vals.length }),
      variant: "default" as const,
    };
  };

  /** Sync now: every settled channel of a LIVE listing. */
  const syncTargets = rows.filter(canPush).flatMap((r) =>
    OTA_PLATFORMS.filter((p) => {
      // A booking conflict is resolved on the channel: a resync would only clear its flag.
      if (isBookingConflict(r.channels[p])) return false;
      const state = cellState(r, p);
      return state === "on" || state === "error";
    }).map((platform) => ({ listingId: r.listingId, platform })),
  );
  const pendingRow = pending ? rows.find((r) => r.listingId === pending.listingId) : null;
  const pendingPlatform = pending ? PLATFORM_LABELS[pending.platform] : null;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {t("manager.ota.title")}
            </h1>
            {isSandbox && <SandboxBadge />}
          </div>
          <p className="text-sm text-muted-foreground mt-1">{t("manager.ota.subtitle")}</p>
        </div>
        <Button
          onClick={() => void handleSyncAll()}
          disabled={syncingAll || syncTargets.length === 0}
        >
          {syncingAll ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          {t("manager.ota.syncNow")}
        </Button>
      </div>

      <Card>
        <CardContent className="py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          {knownAdapterMode && (
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">{t("manager.ota.channelAdapters")}</span>
              <span className="font-medium">
                {t(`manager.ota.adapterModes.${knownAdapterMode}`)}
              </span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">{t("manager.ota.lastSyncLabel")}</span>
            <span className="font-medium">
              {lastSyncAt ? formatTimeAgo(lastSyncAt, t) : t("manager.ota.neverSynced")}
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("manager.ota.listingsChannels")}</CardTitle>
            </CardHeader>
            <CardContent>
              {rows.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  {t("manager.ota.noListings")}
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("manager.ota.colListing")}</TableHead>
                      {OTA_PLATFORMS.map((p) => (
                        <TableHead key={p} className="text-center">
                          {PLATFORM_LABELS[p]}
                        </TableHead>
                      ))}
                      <TableHead>{t("manager.ota.colOverall")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => {
                      const overall = overallStatus(r);
                      return (
                        <TableRow key={r.listingId}>
                          <TableCell>
                            <div className="font-medium">{r.title}</div>
                            <div className="text-xs text-muted-foreground">
                              {(r.propertyId && propertyNames.get(r.propertyId)) ?? ""}
                            </div>
                          </TableCell>
                          {OTA_PLATFORMS.map((p) => {
                            const s = cellState(r, p);
                            return (
                              <TableCell key={p} className="text-center">
                                <PlatformCell
                                  state={s}
                                  channel={r.channels[p]}
                                  canConnect={canPush(r)}
                                  onClick={() => togglePlatform(r.listingId, p, s)}
                                />
                              </TableCell>
                            );
                          })}
                          <TableCell>
                            <Badge variant={overall.variant}>{overall.label}</Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {errorRows.length > 0 && (
            <Card className="border-orange-300 dark:border-orange-700 bg-orange-50/60 dark:bg-orange-950/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2 text-orange-700 dark:text-orange-400">
                  <AlertTriangle className="h-4 w-4" />
                  {t("manager.ota.syncErrors")}
                </CardTitle>
                <div className="text-sm text-muted-foreground">
                  {Array.from(errorsByPlatform.entries()).map(([platform, count]) => (
                    <div key={platform}>
                      {t("manager.ota.errorsByPlatform", { count })}{" "}
                      <strong>{PLATFORM_LABELS[platform]}</strong>
                    </div>
                  ))}
                </div>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("manager.ota.colListing")}</TableHead>
                      <TableHead>{t("manager.ota.colPlatform")}</TableHead>
                      <TableHead>{t("manager.ota.colError")}</TableHead>
                      <TableHead className="text-right">{t("common.actions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {errorRows.map((e) => {
                      const busy = inFlight.has(cellKey(e.listingId, e.platform));
                      const pushable = canPush(e);
                      return (
                        <TableRow key={`${e.listingId}-${e.platform}`}>
                          <TableCell className="font-medium">{e.title}</TableCell>
                          <TableCell>{PLATFORM_LABELS[e.platform]}</TableCell>
                          <TableCell className="text-muted-foreground text-sm">
                            {e.channel.lastError || t("manager.ota.errorReason")}
                          </TableCell>
                          <TableCell className="text-right">
                            {isBookingConflict(e.channel) ? (
                              <span className="text-xs text-muted-foreground">
                                {t("manager.ota.bookingConflictHint")}
                              </span>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy || !pushable}
                                title={pushable ? undefined : t("manager.ota.pushLiveOnly")}
                                onClick={() => retrySync(e.listingId, e.platform)}
                              >
                                <RefreshCw className={cn("h-3.5 w-3.5", busy && "animate-spin")} />
                                {t("manager.ota.retry")}
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">{t("manager.ota.pricingOverride")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>{t("manager.ota.selectListing")}</Label>
              <Select value={selectedId} onValueChange={setSelectedListing}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {rows.map((r) => (
                    <SelectItem key={r.listingId} value={r.listingId}>
                      {r.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedId && (
              <div className="space-y-3">
                {OTA_PLATFORMS.map((p) => (
                  <div key={p} className="rounded-md border p-3 space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{PLATFORM_LABELS[p]}</span>
                      {basePrice !== undefined && (
                        <span className="text-muted-foreground">
                          {t("manager.ota.nightlyRon", { price: basePrice })}
                        </span>
                      )}
                    </div>
                    <Input
                      type="number"
                      placeholder={t("manager.ota.overridePlaceholder")}
                      value={overrides[selectedId]?.[p] ?? ""}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [selectedId]: {
                            ...prev[selectedId],
                            [p]: e.target.value,
                          },
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs text-muted-foreground">{t("manager.ota.overrideHint")}</p>

            <Button
              className="w-full"
              disabled={!selectedId}
              onClick={() =>
                toast.success(t("manager.ota.overridesSavedTitle"), {
                  description: t("manager.ota.overridesSavedDesc"),
                })
              }
            >
              {t("manager.ota.saveOverrides")}
            </Button>
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.nextState === "on"
                ? t("manager.ota.confirmPublishTitle", {
                    title: pendingRow?.title,
                    platform: pendingPlatform,
                  })
                : t("manager.ota.confirmRemoveTitle", {
                    title: pendingRow?.title,
                    platform: pendingPlatform,
                  })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.nextState === "on"
                ? t("manager.ota.confirmPublishDesc")
                : t("manager.ota.confirmRemoveDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmToggle}>
              {t("manager.ota.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function OtaSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-72" />
      <Skeleton className="h-12 w-full" />
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    </div>
  );
}

function PlatformCell({
  state,
  channel,
  canConnect,
  onClick,
}: {
  state: OtaCellState;
  channel?: OtaChannel;
  /** False for a listing that is not LIVE: an off cell cannot be switched on. */
  canConnect: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  if (state === "syncing") {
    return (
      <div className="flex justify-center">
        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
      </div>
    );
  }
  if (state === "error") {
    return (
      <button
        onClick={onClick}
        className="flex items-center justify-center gap-1 text-orange-600 dark:text-orange-300 hover:text-orange-700 mx-auto"
        title={channel?.lastError || t("manager.ota.syncErrorTooltip")}
      >
        <AlertTriangle className="h-4 w-4" />
      </button>
    );
  }
  return (
    <div className="flex justify-center">
      <Switch
        checked={state === "on"}
        onCheckedChange={onClick}
        disabled={state === "off" && !canConnect}
        title={state === "off" && !canConnect ? t("manager.ota.pushLiveOnly") : undefined}
        className={cn(state === "on" && "data-[state=checked]:bg-emerald-600")}
      />
    </div>
  );
}

/** Shown while the API runs the sandbox channel adapters (nothing reaches a real channel). */
function SandboxBadge() {
  const { t } = useTranslation();
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge
            variant="outline"
            tabIndex={0}
            className="gap-1 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
          >
            <FlaskConical className="h-3 w-3" />
            {t("manager.ota.sandbox")}
          </Badge>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{t("manager.ota.sandboxHint")}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  WifiOff,
} from "lucide-react";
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
import { useAuth } from "@/lib/auth-context";
import { listings, properties } from "@/data/mockData";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/manager/ota")({
  component: OtaManagementPage,
});

type OtaState = "on" | "off" | "error" | "syncing";
type OtaPlatform = "airbnb" | "booking" | "vrbo" | "expedia";

const PLATFORMS: { key: OtaPlatform; label: string }[] = [
  { key: "airbnb", label: "Airbnb" },
  { key: "booking", label: "Booking.com" },
  { key: "vrbo", label: "Vrbo" },
  { key: "expedia", label: "Expedia" },
];

interface OtaRow {
  listingId: string;
  title: string;
  property: string;
  basePrice: number;
  states: Record<OtaPlatform, OtaState>;
}

const INITIAL_ROWS: OtaRow[] = [
  {
    listingId: "list-1",
    title: "Vila Oana - cazare premium Poiana Brașov",
    property: "Vila Oana - Poiana Brașov",
    basePrice: 189,
    states: { airbnb: "on", booking: "on", vrbo: "off", expedia: "error" },
  },
  {
    listingId: "list-2",
    title: "Apartament boutique Centrul Vechi",
    property: "Apartament Centrul Vechi",
    basePrice: 245,
    states: { airbnb: "on", booking: "error", vrbo: "on", expedia: "off" },
  },
  {
    listingId: "list-5",
    title: "Vila Oana - pachet sezon de iarnă",
    property: "Vila Oana - Poiana Brașov",
    basePrice: 320,
    states: { airbnb: "off", booking: "on", vrbo: "off", expedia: "on" },
  },
  {
    listingId: "list-6",
    title: "Apartament Lipscani - listare arhivată",
    property: "Apartament Centrul Vechi",
    basePrice: 160,
    states: { airbnb: "off", booking: "error", vrbo: "off", expedia: "off" },
  },
];

function OtaManagementPage() {
  const { t } = useTranslation();
  const { role } = useAuth();

  const [rows, setRows] = useState<OtaRow[]>(INITIAL_ROWS);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState(t("manager.ota.lastSyncMin", { count: 14 }));
  const [pending, setPending] = useState<
    | { listingId: string; platform: OtaPlatform; nextState: OtaState }
    | null
  >(null);
  const [selectedListing, setSelectedListing] = useState<string>(
    INITIAL_ROWS[0].listingId,
  );
  const [overrides, setOverrides] = useState<
    Record<string, Partial<Record<OtaPlatform, string>>>
  >({});

  if (role !== "PUBLISHING_MANAGER") {
    return (
      <EmptyState
        title={t("common.accessRestricted")}
        description={t("manager.ota.accessRestricted")}
      />
    );
  }

  const errorRows = useMemo(
    () =>
      rows.flatMap((r) =>
        PLATFORMS.filter((p) => r.states[p.key] === "error").map((p) => ({
          listingId: r.listingId,
          title: r.title,
          platform: p,
        })),
      ),
    [rows],
  );

  const errorsByPlatform = useMemo(() => {
    const m = new Map<string, number>();
    errorRows.forEach((e) => m.set(e.platform.label, (m.get(e.platform.label) ?? 0) + 1));
    return m;
  }, [errorRows]);

  const handleSyncAll = () => {
    setSyncing(true);
    setTimeout(() => {
      setSyncing(false);
      setLastSync(t("manager.ota.lastSyncSeconds"));
      toast.success(t("manager.ota.syncCompleteTitle"), {
        description: t("manager.ota.syncCompleteDesc"),
      });
    }, 1400);
  };

  const togglePlatform = (
    listingId: string,
    platform: OtaPlatform,
    state: OtaState,
  ) => {
    if (state === "syncing") return;
    const next: OtaState = state === "on" ? "off" : "on";
    setPending({ listingId, platform, nextState: next });
  };

  const confirmToggle = () => {
    if (!pending) return;
    const { listingId, platform, nextState } = pending;
    setPending(null);
    setRows((prev) =>
      prev.map((r) =>
        r.listingId === listingId
          ? { ...r, states: { ...r.states, [platform]: "syncing" } }
          : r,
      ),
    );
    setTimeout(() => {
      setRows((prev) =>
        prev.map((r) =>
          r.listingId === listingId
            ? { ...r, states: { ...r.states, [platform]: nextState } }
            : r,
        ),
      );
      const row = rows.find((r) => r.listingId === listingId);
      const platformLabel = PLATFORMS.find((p) => p.key === platform)?.label;
      toast.success(
        nextState === "on"
          ? t("manager.ota.publishedOnToast", { platform: platformLabel })
          : t("manager.ota.removedFromToast", { platform: platformLabel }),
        { description: row?.title },
      );
    }, 1100);
  };

  const retrySync = (listingId: string, platform: OtaPlatform) => {
    setRows((prev) =>
      prev.map((r) =>
        r.listingId === listingId
          ? { ...r, states: { ...r.states, [platform]: "syncing" } }
          : r,
      ),
    );
    setTimeout(() => {
      setRows((prev) =>
        prev.map((r) =>
          r.listingId === listingId
            ? { ...r, states: { ...r.states, [platform]: "on" } }
            : r,
        ),
      );
      toast.success(t("manager.ota.syncSuccess"));
    }, 1200);
  };

  const overallStatus = (r: OtaRow) => {
    const vals = Object.values(r.states);
    if (vals.some((v) => v === "error"))
      return { label: t("manager.ota.statusErrors"), variant: "destructive" as const };
    if (vals.some((v) => v === "syncing"))
      return { label: t("manager.ota.statusSyncing"), variant: "secondary" as const };
    const onCount = vals.filter((v) => v === "on").length;
    if (onCount === 0) return { label: t("manager.ota.statusInactive"), variant: "outline" as const };
    return {
      label: t("manager.ota.statusLive", { on: onCount, total: vals.length }),
      variant: "default" as const,
    };
  };

  const selectedRow = rows.find((r) => r.listingId === selectedListing);
  const pendingRow = pending ? rows.find((r) => r.listingId === pending.listingId) : null;
  const pendingPlatform = pending
    ? PLATFORMS.find((p) => p.key === pending.platform)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("manager.ota.title")}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {t("manager.ota.subtitle")}
          </p>
        </div>
        <Button onClick={handleSyncAll} disabled={syncing}>
          {syncing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          {t("manager.ota.syncNow")}
        </Button>
      </div>

      <Card>
        <CardContent className="py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span className="text-muted-foreground">{t("manager.ota.channelManager")}</span>
            <span className="font-medium">{t("manager.ota.connectedHostaway")}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">{t("manager.ota.lastSyncLabel")}</span>
            <span className="font-medium">{lastSync}</span>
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
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("manager.ota.colListing")}</TableHead>
                    {PLATFORMS.map((p) => (
                      <TableHead key={p.key} className="text-center">
                        {p.label}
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
                            {r.property}
                          </div>
                        </TableCell>
                        {PLATFORMS.map((p) => {
                          const s = r.states[p.key];
                          return (
                            <TableCell key={p.key} className="text-center">
                              <PlatformCell
                                state={s}
                                onClick={() =>
                                  togglePlatform(r.listingId, p.key, s)
                                }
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
                  {Array.from(errorsByPlatform.entries()).map(
                    ([platform, count]) => (
                      <div key={platform}>
                        {t("manager.ota.errorsByPlatform", { count })}{" "}
                        <strong>{platform}</strong>
                      </div>
                    ),
                  )}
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
                    {errorRows.map((e) => (
                      <TableRow key={`${e.listingId}-${e.platform.key}`}>
                        <TableCell className="font-medium">{e.title}</TableCell>
                        <TableCell>{e.platform.label}</TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {t("manager.ota.errorReason")}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              retrySync(e.listingId, e.platform.key)
                            }
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            {t("manager.ota.retry")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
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
              <Select
                value={selectedListing}
                onValueChange={setSelectedListing}
              >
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

            {selectedRow && (
              <div className="space-y-3">
                {PLATFORMS.map((p) => (
                  <div
                    key={p.key}
                    className="rounded-md border p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{p.label}</span>
                      <span className="text-muted-foreground">
                        {t("manager.ota.nightlyRon", { price: selectedRow.basePrice })}
                      </span>
                    </div>
                    <Input
                      type="number"
                      placeholder={t("manager.ota.overridePlaceholder")}
                      value={overrides[selectedListing]?.[p.key] ?? ""}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [selectedListing]: {
                            ...prev[selectedListing],
                            [p.key]: e.target.value,
                          },
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              {t("manager.ota.overrideHint")}
            </p>

            <Button
              className="w-full"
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

      <AlertDialog
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.nextState === "on"
                ? t("manager.ota.confirmPublishTitle", { title: pendingRow?.title, platform: pendingPlatform?.label })
                : t("manager.ota.confirmRemoveTitle", { title: pendingRow?.title, platform: pendingPlatform?.label })}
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

function PlatformCell({
  state,
  onClick,
}: {
  state: OtaState;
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
        title={t("manager.ota.syncErrorTooltip")}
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
        className={cn(state === "on" && "data-[state=checked]:bg-emerald-600")}
      />
    </div>
  );
}

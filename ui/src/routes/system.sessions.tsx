import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Monitor,
  Smartphone,
  Tablet,
  MapPin,
  Clock,
  ShieldAlert,
  Activity,
  Users as UsersIcon,
  type LucideIcon,
} from "lucide-react";

import { useAppTranslation } from "@/hooks/use-app-translation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { KpiSkeletons, TableSkeleton } from "@/components/ui/loading-skeletons";
import { QueryErrorState } from "@/components/shared/query-error-state";
import {
  useNotifyUser,
  useSessions,
  useTerminateAllSessions,
  useTerminateSession,
} from "@/hooks/queries/use-sessions";
import { cn } from "@/lib/utils";
import { apiErrorMessage } from "@/lib/mutation-errors";
import { groupSessionsByUser, newSuspiciousSessions, suspiciousIds } from "@/lib/session-list";
import { formatTimeAgo } from "@/lib/time-ago";
import type { UserSession } from "@/types/session.types";
import type { Role } from "@/lib/roles";

export const Route = createFileRoute("/system/sessions")({
  component: SystemSessionsPage,
});

type ViewFilter = "all" | "concurrent" | "flagged" | "mine";

const ROLES_LIST: Role[] = ["OWNER", "AGENT", "PUBLISHING_MANAGER", "ORG_ADMIN", "DEVELOPER"];

function useTimeAgo() {
  const { t } = useAppTranslation();
  return (iso: string): string => {
    const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
    if (diffMin < 1) return t("common.justNow");
    if (diffMin < 60) return t("common.minAgo", { n: diffMin });
    const h = Math.floor(diffMin / 60);
    if (h < 24) return t("common.hourAgo", { n: h });
    return t("common.dayAgo", { n: Math.floor(h / 24) });
  };
}

const hasCurrentSession = (list: readonly UserSession[]) => list.some((s) => s.isCurrentSession);

function sessionStatus(s: UserSession): "active" | "idle" | "suspicious" {
  if (s.isSuspicious) return "suspicious";
  const min = (Date.now() - new Date(s.lastActivityAt).getTime()) / 60_000;
  return min <= 15 ? "active" : "idle";
}

function DeviceIcon({ type, className }: { type: UserSession["deviceType"]; className?: string }) {
  const Icon: LucideIcon = type === "mobile" ? Smartphone : type === "tablet" ? Tablet : Monitor;
  return <Icon className={cn("h-4 w-4", className)} />;
}

function RoleBadge({ role }: { role: Role }) {
  const { t } = useAppTranslation();
  return (
    <Badge variant="outline" className="border-slate-700 text-slate-300 bg-slate-900">
      {t(`roles.${role}`)}
    </Badge>
  );
}

function StatusBadge({ status }: { status: "active" | "idle" | "suspicious" }) {
  const { t } = useAppTranslation();
  if (status === "suspicious") {
    return (
      <Badge className="bg-red-500/15 text-red-400 border-red-500/30">
        {t("system.sessions.suspicious")}
      </Badge>
    );
  }
  if (status === "idle") {
    return (
      <Badge className="bg-slate-700/40 text-slate-300 border-slate-600">
        {t("system.sessions.idle")}
      </Badge>
    );
  }
  return (
    <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30">
      {t("system.sessions.active")}
    </Badge>
  );
}

function SystemSessionsPage() {
  const { t } = useAppTranslation();
  const timeAgo = useTimeAgo();
  const sessionsQuery = useSessions();
  const terminateMutation = useTerminateSession();
  const terminateAllMutation = useTerminateAllSessions();
  const notifyMutation = useNotifyUser();
  const sessions = useMemo(() => sessionsQuery.data ?? [], [sessionsQuery.data]);
  // "Reviewed" is a local triage note of this admin — there is no API for it.
  const [reviewedUsers, setReviewedUsers] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [view, setView] = useState<ViewFilter>("all");
  const [orgFilter, setOrgFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [flaggedOpen, setFlaggedOpen] = useState(true);
  const [expandedUser, setExpandedUser] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(20);
  const flaggedSectionRef = useRef<HTMLDivElement | null>(null);
  // Suspicious session ids of the previous poll; null until the first data arrives (no toasts for it).
  const suspiciousIdsRef = useRef<Set<string> | null>(null);

  // Toast every session that became suspicious (new or newly flagged) since the previous poll.
  useEffect(() => {
    const data = sessionsQuery.data;
    if (!data) return;
    const previous = suspiciousIdsRef.current;
    suspiciousIdsRef.current = suspiciousIds(data);
    if (!previous) return;
    for (const s of newSuspiciousSessions(previous, data)) {
      toast.error(t("system.sessions.newSuspiciousSession", { user: s.userName }), {
        icon: <AlertTriangle className="h-4 w-4" />,
        action: {
          label: t("system.sessions.review"),
          onClick: () =>
            flaggedSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
        },
      });
    }
  }, [sessionsQuery.data, t]);

  const groups = useMemo(() => groupSessionsByUser(sessions), [sessions]);

  const concurrentGroups = useMemo(() => groups.filter((g) => g.sessionCount >= 2), [groups]);
  const flaggedGroups = useMemo(
    () => concurrentGroups.filter((g) => g.isFlagged && !reviewedUsers[g.userId]),
    [concurrentGroups, reviewedUsers],
  );
  const reviewedFlagged = concurrentGroups.filter((g) => g.isFlagged && reviewedUsers[g.userId]);

  const orgsList = useMemo(() => {
    const set = new Set<string>();
    sessions.forEach((s) => s.organizationName && set.add(s.organizationName));
    return Array.from(set).sort();
  }, [sessions]);

  const filteredAll = useMemo(() => {
    let list = sessions;
    if (view === "concurrent") {
      const ids = new Set(concurrentGroups.map((g) => g.userId));
      list = list.filter((s) => ids.has(s.userId));
    } else if (view === "flagged") {
      const ids = new Set(flaggedGroups.map((g) => g.userId));
      list = list.filter((s) => ids.has(s.userId));
    } else if (view === "mine") {
      list = list.filter((s) => s.isCurrentSession);
    }
    if (orgFilter !== "all") list = list.filter((s) => s.organizationName === orgFilter);
    if (roleFilter !== "all") list = list.filter((s) => s.userRole === roleFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (s) =>
          s.userName.toLowerCase().includes(q) ||
          s.userEmail.toLowerCase().includes(q) ||
          s.ipAddress.toLowerCase().includes(q),
      );
    }
    return list;
  }, [sessions, view, orgFilter, roleFilter, search, concurrentGroups, flaggedGroups]);

  const lastUpdated = sessionsQuery.dataUpdatedAt
    ? formatTimeAgo(new Date(sessionsQuery.dataUpdatedAt).toISOString(), t)
    : "";
  const onError = (err: unknown) => toast.error(apiErrorMessage(err, t));

  // Actions
  const terminateSession = (session: UserSession) => {
    terminateMutation.mutate(session.sessionId, {
      onSuccess: () =>
        toast.success(t("system.sessions.terminateSuccess", { user: session.userName })),
      onError,
    });
  };
  const terminateAll = (userId: string, userName: string) => {
    terminateAllMutation.mutate(userId, {
      onSuccess: () => toast.success(t("system.sessions.terminateAllSuccess", { user: userName })),
      onError,
    });
  };
  const notifyUser = (userId: string, email: string) => {
    notifyMutation.mutate(userId, {
      onSuccess: () => toast.success(t("system.sessions.notifySuccess", { email })),
      onError,
    });
  };
  const dismissGroup = (userId: string) => {
    setReviewedUsers((prev) => ({ ...prev, [userId]: Date.now() }));
  };
  const refresh = async () => {
    const result = await sessionsQuery.refetch();
    if (!result.isError) toast.success(t("common.success"));
  };

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold text-slate-100">{t("system.sessions.title")}</h1>
        <p className="text-sm text-slate-400 mt-1">{t("system.sessions.subtitle")}</p>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-xs text-slate-500">
          {t("system.lastUpdated")}: <span suppressHydrationWarning>{lastUpdated || "\u00A0"}</span>
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={refresh}
          disabled={sessionsQuery.isFetching}
          className="bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className={cn("h-4 w-4", sessionsQuery.isFetching && "animate-spin")} />{" "}
          {t("system.refresh")}
        </Button>
      </div>
    </div>
  );

  if (sessionsQuery.isPending) {
    return (
      <div className="space-y-6 text-slate-200">
        {header}
        <KpiSkeletons count={4} cols="sm:grid-cols-2 xl:grid-cols-4" />
        <TableSkeleton columns={7} rows={6} />
      </div>
    );
  }

  if (sessionsQuery.isError && !sessionsQuery.data) {
    return (
      <div className="space-y-6 text-slate-200">
        {header}
        <QueryErrorState onRetry={() => void sessionsQuery.refetch()} />
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-200">
      {header}

      {/* Flagged alert */}
      {flaggedGroups.length > 0 && (
        <Alert className="bg-red-500/10 border-red-500/40 text-red-200">
          <AlertTriangle className="h-4 w-4 !text-red-400" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>⚠ {t("system.sessions.flaggedAlert", { count: flaggedGroups.length })}</span>
            <Button
              size="sm"
              className="bg-red-500 hover:bg-red-600 text-white"
              onClick={() => {
                setFlaggedOpen(true);
                flaggedSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              {t("system.sessions.reviewFlagged")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <SummaryCard
          icon={<Activity className="h-5 w-5 text-blue-400" />}
          value={sessions.length}
          label={t("system.sessions.totalActiveSessions")}
          border="border-l-blue-500"
        />
        <SummaryCard
          icon={<UsersIcon className="h-5 w-5 text-emerald-400" />}
          value={groups.length}
          label={t("system.sessions.usersOnline")}
          border="border-l-emerald-500"
        />
        <SummaryCard
          icon={<Monitor className="h-5 w-5 text-orange-400" />}
          value={concurrentGroups.length}
          label={t("system.sessions.concurrentSessions")}
          border="border-l-orange-500"
          suffix={t("system.sessions.usersSuffix")}
        />
        <SummaryCard
          icon={<ShieldAlert className="h-5 w-5 text-red-400" />}
          value={flaggedGroups.length}
          label={t("system.sessions.suspiciousActivity")}
          border="border-l-red-500"
          suffix={t("system.sessions.flaggedSuffix")}
        />
      </div>

      {/* Filter bar */}
      <Card className="bg-slate-900 border-slate-800">
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <Input
            placeholder={t("system.sessions.searchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm bg-slate-950 border-slate-700 text-slate-200 placeholder:text-slate-500"
          />
          <Select value={view} onValueChange={(v) => setView(v as ViewFilter)}>
            <SelectTrigger className="w-[180px] bg-slate-950 border-slate-700 text-slate-200">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("system.sessions.viewAll")}</SelectItem>
              <SelectItem value="concurrent">{t("system.sessions.viewConcurrent")}</SelectItem>
              <SelectItem value="flagged">{t("system.sessions.viewFlagged")}</SelectItem>
              <SelectItem value="mine">{t("system.sessions.viewMine")}</SelectItem>
            </SelectContent>
          </Select>
          <Select value={orgFilter} onValueChange={setOrgFilter}>
            <SelectTrigger className="w-[200px] bg-slate-950 border-slate-700 text-slate-200">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("system.sessions.allOrgs")}</SelectItem>
              {orgsList.map((o) => (
                <SelectItem key={o} value={o}>
                  {o}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-[180px] bg-slate-950 border-slate-700 text-slate-200">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("system.sessions.allRoles")}</SelectItem>
              {ROLES_LIST.map((r) => (
                <SelectItem key={r} value={r}>
                  {t(`roles.${r}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Flagged section */}
      <div ref={flaggedSectionRef}>
        <Card className="bg-slate-900 border-slate-800">
          <CardContent className="p-5">
            <button
              type="button"
              className="w-full flex items-center justify-between"
              onClick={() => setFlaggedOpen((v) => !v)}
            >
              <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
                🚨 {t("system.sessions.flaggedSessions", { count: flaggedGroups.length })}
              </h2>
              {flaggedOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {flaggedOpen && (
              <div className="mt-4 space-y-4">
                {flaggedGroups.length === 0 && (
                  <p className="text-sm text-slate-400">{t("common.noResults")}</p>
                )}
                {flaggedGroups.map((g) => (
                  <div
                    key={g.userId}
                    className="rounded-lg border border-red-500/40 bg-red-500/5 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                      <div>
                        <div className="font-semibold text-slate-100 flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                          {g.userName} ·{" "}
                          <span className="text-slate-400 font-normal">{g.userEmail}</span>
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          <RoleBadgeInline role={g.userRole} /> · {g.organizationName ?? "—"} ·{" "}
                          {t("system.sessions.concurrentCount", { count: g.sessionCount })}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {g.sessions.map((s, i) => (
                        <SessionLine
                          key={s.sessionId}
                          index={i + 1}
                          session={s}
                          onTerminate={() => terminateSession(s)}
                        />
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2 mt-4">
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={hasCurrentSession(g.sessions)}
                        title={
                          hasCurrentSession(g.sessions)
                            ? t("system.sessions.currentSessionHint")
                            : undefined
                        }
                        onClick={() => terminateAll(g.userId, g.userName)}
                      >
                        {t("system.sessions.terminateAll")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800"
                        onClick={() => notifyUser(g.userId, g.userEmail)}
                      >
                        {t("system.sessions.notifyUser")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                        onClick={() => dismissGroup(g.userId)}
                      >
                        {t("system.sessions.dismiss")}
                      </Button>
                    </div>
                  </div>
                ))}

                {reviewedFlagged.map((g) => (
                  <div
                    key={g.userId}
                    className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-sm text-slate-500"
                  >
                    {g.userName} · {g.userEmail} — {t("system.sessions.dismissed")} ·{" "}
                    {t("system.justNow")}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* All concurrent */}
      <Card className="bg-slate-900 border-slate-800">
        <CardContent className="p-5">
          <h2 className="text-lg font-semibold text-slate-100 mb-4">
            {t("system.sessions.allConcurrent", { count: concurrentGroups.length })}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-left">
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colUser")}</th>
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colRole")}</th>
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colOrg")}</th>
                  <th className="py-2 px-2 font-medium text-center">
                    {t("system.sessions.colSessions")}
                  </th>
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colDevices")}</th>
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colLastActivity")}</th>
                  <th className="py-2 px-2 font-medium text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {concurrentGroups.map((g) => {
                  const isOpen = expandedUser === g.userId;
                  const latest = g.sessions.reduce((a, b) =>
                    new Date(a.lastActivityAt) > new Date(b.lastActivityAt) ? a : b,
                  );
                  return (
                    <Fragment key={g.userId}>
                      <tr
                        className="border-b border-slate-800/60 cursor-pointer hover:bg-slate-800/30"
                        onClick={() => setExpandedUser(isOpen ? null : g.userId)}
                      >
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-2">
                            {isOpen ? (
                              <ChevronUp className="h-4 w-4 text-slate-400" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-slate-400" />
                            )}
                            <div>
                              <div className="text-slate-100 font-medium">{g.userName}</div>
                              <div className="text-xs text-slate-500">{g.userEmail}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <RoleBadge role={g.userRole} />
                        </td>
                        <td className="py-2.5 px-2 text-slate-300">{g.organizationName ?? "—"}</td>
                        <td className="py-2.5 px-2 text-center">
                          <Badge
                            className={cn(
                              "border",
                              g.isFlagged
                                ? "bg-red-500/15 text-red-400 border-red-500/30"
                                : "bg-slate-800 text-slate-200 border-slate-700",
                            )}
                          >
                            {g.sessionCount}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-1.5 text-slate-400">
                            {Array.from(new Set(g.sessions.map((s) => s.deviceType))).map((d) => (
                              <DeviceIcon key={d} type={d} />
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-slate-400 text-xs">
                          {timeAgo(latest.lastActivityAt)}
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 bg-slate-950 border-slate-700 text-slate-200 hover:bg-slate-800"
                            disabled={hasCurrentSession(g.sessions)}
                            title={
                              hasCurrentSession(g.sessions)
                                ? t("system.sessions.currentSessionHint")
                                : undefined
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              terminateAll(g.userId, g.userName);
                            }}
                          >
                            {t("system.sessions.terminateAll")}
                          </Button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-950/40">
                          <td colSpan={7} className="px-4 py-3">
                            <div className="space-y-2">
                              {g.sessions.map((s) => (
                                <div
                                  key={s.sessionId}
                                  className="flex flex-wrap items-center gap-3 text-xs border border-slate-800 rounded-md px-3 py-2"
                                >
                                  <span className="flex items-center gap-1.5 text-slate-300">
                                    <DeviceIcon type={s.deviceType} /> {s.browser}
                                  </span>
                                  <span className="text-slate-400">{s.os}</span>
                                  <span className="flex items-center gap-1 text-slate-400">
                                    <MapPin className="h-3 w-3" /> {s.location}
                                  </span>
                                  <span className="text-slate-500">{s.ipAddress}</span>
                                  <span className="flex items-center gap-1 text-slate-400">
                                    <Clock className="h-3 w-3" /> {timeAgo(s.loginAt)}
                                  </span>
                                  <span className="text-slate-400">
                                    · {timeAgo(s.lastActivityAt)}
                                  </span>
                                  <StatusBadge status={sessionStatus(s)} />
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="ml-auto h-7 text-red-400 hover:text-red-300 hover:bg-red-500/10"
                                    disabled={s.isCurrentSession}
                                    title={
                                      s.isCurrentSession
                                        ? t("system.sessions.currentSessionHint")
                                        : undefined
                                    }
                                    onClick={() => terminateSession(s)}
                                  >
                                    {t("system.sessions.terminate")}
                                  </Button>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* All active */}
      <Card className="bg-slate-900 border-slate-800">
        <CardContent className="p-5">
          <h2 className="text-lg font-semibold text-slate-100 mb-4">
            {t("system.sessions.allActive")}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-left">
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colUser")}</th>
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colRole")}</th>
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colOrg")}</th>
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colDevice")}</th>
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colLocation")}</th>
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colLoginTime")}</th>
                  <th className="py-2 px-2 font-medium">{t("system.sessions.colLastActivity")}</th>
                  <th className="py-2 px-2 font-medium">{t("common.status")}</th>
                  <th className="py-2 px-2 font-medium text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredAll.slice(0, visibleCount).map((s) => (
                  <tr key={s.sessionId} className="border-b border-slate-800/60">
                    <td className="py-2.5 px-2">
                      <div className="text-slate-100">{s.userName}</div>
                      <div className="text-xs text-slate-500">{s.userEmail}</div>
                    </td>
                    <td className="py-2.5 px-2">
                      <RoleBadge role={s.userRole} />
                    </td>
                    <td className="py-2.5 px-2 text-slate-300">{s.organizationName ?? "—"}</td>
                    <td className="py-2.5 px-2 text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <DeviceIcon type={s.deviceType} /> {s.browser}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-slate-300">{s.location}</td>
                    <td className="py-2.5 px-2 text-slate-400 text-xs">{timeAgo(s.loginAt)}</td>
                    <td className="py-2.5 px-2 text-slate-400 text-xs">
                      {timeAgo(s.lastActivityAt)}
                    </td>
                    <td className="py-2.5 px-2">
                      <StatusBadge status={sessionStatus(s)} />
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-red-400 hover:text-red-300 hover:bg-red-500/10"
                        disabled={s.isCurrentSession}
                        title={
                          s.isCurrentSession ? t("system.sessions.currentSessionHint") : undefined
                        }
                        onClick={() => terminateSession(s)}
                      >
                        {t("system.sessions.terminate")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visibleCount < filteredAll.length && (
            <div className="flex justify-center mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setVisibleCount((c) => c + 20)}
                className="bg-slate-950 border-slate-700 text-slate-200 hover:bg-slate-800"
              >
                {t("common.loadMore")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function RoleBadgeInline({ role }: { role: Role }) {
  const { t } = useAppTranslation();
  return (
    <span className="inline-block text-[11px] font-medium uppercase tracking-wide text-slate-300">
      {t(`roles.${role}`)}
    </span>
  );
}

function SessionLine({
  index,
  session,
  onTerminate,
}: {
  index: number;
  session: UserSession;
  onTerminate: () => void;
}) {
  const { t } = useAppTranslation();
  const timeAgo = useTimeAgo();
  return (
    <div
      className={cn(
        "rounded-md border px-3 py-2 text-sm",
        session.isSuspicious
          ? "border-red-500/40 bg-red-500/5"
          : "border-slate-800 bg-slate-950/40",
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-slate-500 text-xs w-16 shrink-0">
          {t("system.sessions.sessionN", { n: index })}
        </span>
        <span className="flex items-center gap-1.5 text-slate-200">
          <DeviceIcon type={session.deviceType} /> {session.browser}
        </span>
        <span className="text-slate-400 text-xs">· {session.os}</span>
        <span className="text-slate-400 text-xs flex items-center gap-1">
          <MapPin className="h-3 w-3" /> {session.location}
        </span>
        <span className="text-slate-500 text-xs">IP: {session.ipAddress}</span>
        <span className="text-slate-400 text-xs">· {timeAgo(session.lastActivityAt)}</span>
        <Button
          size="sm"
          variant={session.isSuspicious ? "destructive" : "ghost"}
          className={cn(
            "ml-auto h-7",
            !session.isSuspicious && "text-slate-300 hover:text-slate-100 hover:bg-slate-800",
          )}
          disabled={session.isCurrentSession}
          title={session.isCurrentSession ? t("system.sessions.currentSessionHint") : undefined}
          onClick={onTerminate}
        >
          {t("system.sessions.terminate")}
        </Button>
      </div>
      {session.isSuspicious && session.suspiciousReason && (
        <div className="mt-2 flex items-center gap-2 text-xs text-red-300">
          <ShieldAlert className="h-3.5 w-3.5" />
          <span className="font-semibold uppercase tracking-wide">
            {t("system.sessions.suspicious")}
          </span>
          <span className="text-red-200/80 normal-case">"{session.suspiciousReason}"</span>
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  icon,
  value,
  label,
  border,
  suffix,
}: {
  icon: ReactNode;
  value: number;
  label: string;
  border: string;
  suffix?: string;
}) {
  return (
    <Card className={cn("bg-slate-900 border-slate-800 border-l-4", border)}>
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-3xl font-semibold text-slate-100 tabular-nums">
              {value}
              {suffix && <span className="text-sm font-normal text-slate-400 ml-1">{suffix}</span>}
            </div>
            <div className="text-xs text-slate-400 mt-1">{label}</div>
          </div>
          <div className="h-10 w-10 rounded-lg bg-slate-800/60 flex items-center justify-center">
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

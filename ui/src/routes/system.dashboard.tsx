import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Users,
  Building2,
  Home,
  MonitorSmartphone,
  RefreshCw,
  ArrowUp,
  MoreHorizontal,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RTooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";

import { useAppTranslation } from "@/hooks/use-app-translation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/system/dashboard")({
  component: SystemDashboardPage,
});

type Plan = "Basic" | "Pro" | "Enterprise";
interface OrgRow {
  id: string;
  name: string;
  plan: Plan;
  activeOwners: number;
  totalUsers: number;
  liveListings: number;
  maxUsers: number;
}

const INITIAL_ORGS: OrgRow[] = [
  {
    id: "vila-oana",
    name: "Vila Oana SRL",
    plan: "Pro",
    activeOwners: 187,
    totalUsers: 412,
    liveListings: 48,
    maxUsers: 500,
  },
  {
    id: "sunset-apartments",
    name: "Sunset Apartments",
    plan: "Pro",
    activeOwners: 125,
    totalUsers: 287,
    liveListings: 31,
    maxUsers: 300,
  },
  {
    id: "mountain-retreats",
    name: "Mountain Retreats",
    plan: "Basic",
    activeOwners: 43,
    totalUsers: 98,
    liveListings: 12,
    maxUsers: 100,
  },
  {
    id: "coastal-villas",
    name: "Coastal Villas",
    plan: "Enterprise",
    activeOwners: 201,
    totalUsers: 543,
    liveListings: 67,
    maxUsers: 1000,
  },
  {
    id: "urban-stays",
    name: "Urban Stays",
    plan: "Basic",
    activeOwners: 18,
    totalUsers: 34,
    liveListings: 6,
    maxUsers: 100,
  },
  {
    id: "transylvania-bnb",
    name: "Transylvania B&B",
    plan: "Pro",
    activeOwners: 92,
    totalUsers: 201,
    liveListings: 24,
    maxUsers: 300,
  },
];

const GROWTH_DATA = [
  { month: "Jan", orgs: 2, users: 45 },
  { month: "Feb", orgs: 3, users: 67 },
  { month: "Mar", orgs: 4, users: 89 },
  { month: "Apr", orgs: 2, users: 54 },
  { month: "May", orgs: 5, users: 102 },
  { month: "Jun", orgs: 3, users: 78 },
];

const PLAN_DATA = [
  { name: "Basic", value: 10, color: "#94a3b8" },
  { name: "Pro", value: 11, color: "#6366f1" },
  { name: "Enterprise", value: 3, color: "#a855f7" },
];

interface HealthService {
  name: string;
  status: "operational" | "degraded" | "down";
  detail: string;
}
const HEALTH_SERVICES: HealthService[] = [
  { name: "API Server", status: "operational", detail: "response: 45ms" },
  { name: "Database", status: "operational", detail: "response: 12ms" },
  { name: "Auth Service", status: "operational", detail: "response: 8ms" },
  { name: "OTA Channel Manager", status: "operational", detail: "response: 234ms" },
  { name: "File Storage", status: "operational", detail: "response: 67ms" },
  { name: "Email Service", status: "degraded", detail: "response: 1.2s" },
  { name: "Job Queue (BullMQ)", status: "operational", detail: "jobs/min: 142" },
];

type EventType = "security" | "org" | "limit" | "auth" | "platform";
interface SysEvent {
  type: EventType;
  actionKey: string;
  actionVars?: Record<string, string | number>;
  detailKey: string;
  detailVars?: Record<string, string | number>;
  timeKey: string;
}
const EVENTS: SysEvent[] = [
  {
    type: "security",
    actionKey: "system.events.secConcurrent",
    actionVars: { count: 6, email: "agent@viloana.ro" },
    detailKey: "system.events.secConcurrentDetail",
    timeKey: "system.events.twoMinAgo",
  },
  {
    type: "org",
    actionKey: "system.events.orgNew",
    actionVars: { name: "Urban Stays SRL" },
    detailKey: "system.events.orgNewDetail",
    detailVars: { user: "Maria Ionescu" },
    timeKey: "system.events.oneHourAgo",
  },
  {
    type: "limit",
    actionKey: "system.events.limitReached",
    actionVars: { name: "Sunset Apartments SRL", pct: 96 },
    detailKey: "system.events.limitReachedDetail",
    detailVars: { cur: 287, max: 300 },
    timeKey: "system.events.threeHoursAgo",
  },
  {
    type: "auth",
    actionKey: "system.events.authLogin",
    actionVars: { email: "admin@coastalvillas.ro" },
    detailKey: "system.events.authLoginDetail",
    detailVars: { ip: "89.33.x.x", loc: "Bucharest, RO" },
    timeKey: "system.events.fiveHoursAgo",
  },
  {
    type: "security",
    actionKey: "system.events.secFailed",
    actionVars: { n: 5, email: "unknown@viloana.ro" },
    detailKey: "system.events.secFailedDetail",
    detailVars: { min: 15 },
    timeKey: "system.events.sixHoursAgo",
  },
  {
    type: "platform",
    actionKey: "system.events.platformSync",
    detailKey: "system.events.platformSyncDetail",
    detailVars: { n: 47 },
    timeKey: "system.events.eightHoursAgo",
  },
  {
    type: "auth",
    actionKey: "system.events.authReset",
    actionVars: { email: "owner@transylvania.ro" },
    detailKey: "system.events.authResetDetail",
    timeKey: "system.events.twelveHoursAgo",
  },
  {
    type: "org",
    actionKey: "system.events.orgUpgrade",
    actionVars: { name: "Mountain Retreats SRL", plan: "Pro" },
    detailKey: "system.events.orgUpgradeDetail",
    timeKey: "system.events.oneDayAgo",
  },
];

const EVENT_DOT: Record<EventType, string> = {
  security: "bg-red-500",
  org: "bg-emerald-500",
  limit: "bg-amber-500",
  auth: "bg-sky-500",
  platform: "bg-emerald-500",
};

function usagePct(o: OrgRow) {
  return Math.round((o.totalUsers / o.maxUsers) * 100);
}

function SystemDashboardPage() {
  const { t } = useAppTranslation();
  const navigate = useNavigate();

  const [kpis, setKpis] = useState({
    users: 847,
    orgs: 24,
    owners: 312,
    sessions: 143,
    newThisWeek: 12,
    pending: 3,
    concurrent: 6,
  });
  const [orgs, setOrgs] = useState(INITIAL_ORGS);
  const [search, setSearch] = useState("");
  const [today, setToday] = useState("");

  useEffect(() => {
    setToday(
      new Date().toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
    );
  }, []);

  const filtered = useMemo(
    () => orgs.filter((o) => o.name.toLowerCase().includes(search.toLowerCase())),
    [orgs, search],
  );

  const refresh = () => {
    const jitter = (n: number, max = 3) => n + Math.floor(Math.random() * max) + 1;
    setKpis((k) => ({
      ...k,
      users: jitter(k.users),
      sessions: jitter(k.sessions),
      owners: jitter(k.owners, 2),
    }));
    setOrgs((rows) =>
      rows.map((r) => ({
        ...r,
        totalUsers: Math.min(r.maxUsers, r.totalUsers + Math.floor(Math.random() * 3)),
      })),
    );
  };

  const healthBad = HEALTH_SERVICES.some((s) => s.status !== "operational");

  return (
    <TooltipProvider>
      <div className="space-y-6 text-slate-200">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-100">{t("system.systemDashboard")}</h1>
            <p className="text-sm text-slate-400 mt-1">
              {t("system.platformOverview")} —{" "}
              <span suppressHydrationWarning>{today || "\u00A0"}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">
              {t("system.lastUpdated")}: {t("system.justNow")}
            </span>
            <Button
              variant="outline"
              size="icon"
              onClick={refresh}
              className="bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:text-slate-100"
              aria-label={t("system.refresh")}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Row 1 — KPIs */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <Tooltip>
            <TooltipTrigger asChild>
              <div>
                <KpiCard
                  borderClass="border-l-indigo-500"
                  icon={<Users className="h-5 w-5 text-indigo-400" />}
                  value={kpis.users}
                  label={t("system.activeUsers")}
                  sub={
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <ArrowUp className="h-3 w-3" />+{kpis.newThisWeek} {t("system.thisWeek")}
                    </span>
                  }
                />
              </div>
            </TooltipTrigger>
            <TooltipContent>{t("system.activeUsersTooltip")}</TooltipContent>
          </Tooltip>

          <KpiCard
            borderClass="border-l-purple-500"
            icon={<Building2 className="h-5 w-5 text-purple-400" />}
            value={kpis.orgs}
            label={t("system.registeredOrgs")}
            sub={
              <span className="text-amber-400">
                {kpis.pending} {t("system.pendingActivation")}
              </span>
            }
          />

          <KpiCard
            borderClass="border-l-teal-500"
            icon={<Home className="h-5 w-5 text-teal-400" />}
            value={kpis.owners}
            label={t("system.totalOwners")}
            sub={<span className="text-slate-400">{t("system.acrossAllOrgs")}</span>}
            extra={
              <div className="mt-3 space-y-1.5">
                <OwnerBar name="Vila Oana SRL" count={187} pct={60} color="bg-indigo-500" />
                <OwnerBar name="Sunset Apartments" count={125} pct={40} color="bg-purple-500" />
              </div>
            }
          />

          <button
            type="button"
            onClick={() => navigate({ to: "/system/sessions" })}
            className="text-left"
          >
            <KpiCard
              borderClass="border-l-orange-500"
              icon={<MonitorSmartphone className="h-5 w-5 text-orange-400" />}
              value={kpis.sessions}
              label={t("system.activeSessions")}
              sub={
                <span className="text-red-400 font-semibold animate-pulse">
                  ⚠ {t("system.concurrentSessionsAlert", { n: kpis.concurrent })}
                </span>
              }
            />
          </button>
        </div>

        {/* Row 2 — Orgs table */}
        <Card className="bg-slate-900 border-slate-800 text-slate-200">
          <CardContent className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-semibold text-slate-100">
                {t("system.ownersPerOrganization")}
              </h2>
              <Input
                placeholder={t("system.searchOrganizations")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="max-w-xs bg-slate-950 border-slate-700 text-slate-200 placeholder:text-slate-500"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 text-left">
                    <th className="py-2 px-2 font-medium">{t("system.organizationHeader")}</th>
                    <th className="py-2 px-2 font-medium">{t("system.plan")}</th>
                    <th className="py-2 px-2 font-medium text-right">{t("system.activeOwners")}</th>
                    <th className="py-2 px-2 font-medium text-right">{t("system.totalUsers")}</th>
                    <th className="py-2 px-2 font-medium text-right">{t("system.liveListings")}</th>
                    <th className="py-2 px-2 font-medium text-right">{t("system.maxUsers")}</th>
                    <th className="py-2 px-2 font-medium w-[180px]">{t("system.usage")}</th>
                    <th className="py-2 px-2 font-medium text-right">{t("common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((o) => {
                    const pct = usagePct(o);
                    const tone = pct > 95 ? "bg-red-500/10" : pct >= 80 ? "bg-amber-500/10" : "";
                    const barColor =
                      pct > 95 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500";
                    return (
                      <tr key={o.id} className={cn("border-b border-slate-800/60", tone)}>
                        <td className="py-2.5 px-2 text-slate-100 font-medium">{o.name}</td>
                        <td className="py-2.5 px-2">
                          <PlanBadge plan={o.plan} />
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-300 tabular-nums">
                          {o.activeOwners}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-300 tabular-nums">
                          {o.totalUsers}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-300 tabular-nums">
                          {o.liveListings}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-400 tabular-nums">
                          {o.maxUsers}
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className={cn("h-full transition-all", barColor)}
                                style={{ width: `${Math.min(pct, 100)}%` }}
                              />
                            </div>
                            <span className="text-xs tabular-nums text-slate-300 w-9 text-right">
                              {pct}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 bg-slate-950 border-slate-700 text-slate-200 hover:bg-slate-800"
                              onClick={() => navigate({ to: "/system/organizations" })}
                            >
                              {t("common.view")}
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem>{t("common.edit")}</DropdownMenuItem>
                                <DropdownMenuItem>{t("system.suspend")}</DropdownMenuItem>
                                <DropdownMenuItem>{t("system.viewUsers")}</DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between mt-4 text-sm">
              <span className="text-slate-400">
                {t("system.showingOf", { shown: filtered.length, total: 24 })}
              </span>
              <button
                type="button"
                onClick={() => navigate({ to: "/system/organizations" })}
                className="text-indigo-400 hover:text-indigo-300 hover:underline"
              >
                {t("system.viewAll")}
              </button>
            </div>
          </CardContent>
        </Card>

        {/* Row 3 — Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <Card className="lg:col-span-3 bg-slate-900 border-slate-800">
            <CardContent className="p-5">
              <h3 className="text-base font-semibold text-slate-100 mb-4">
                {t("system.platformGrowth")}
              </h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={GROWTH_DATA} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="month"
                      stroke="#64748b"
                      tick={{ fill: "#94a3b8", fontSize: 12 }}
                    />
                    <YAxis
                      yAxisId="left"
                      stroke="#6366f1"
                      tick={{ fill: "#94a3b8", fontSize: 12 }}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      stroke="#a855f7"
                      tick={{ fill: "#94a3b8", fontSize: 12 }}
                    />
                    <RTooltip
                      contentStyle={{
                        background: "#0f172a",
                        border: "1px solid #334155",
                        borderRadius: 8,
                        color: "#e2e8f0",
                      }}
                    />
                    <Legend wrapperStyle={{ color: "#cbd5e1", paddingTop: 8 }} />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="users"
                      name={t("system.newUsers")}
                      stroke="#6366f1"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="orgs"
                      name={t("system.newOrganizations")}
                      stroke="#a855f7"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 bg-slate-900 border-slate-800">
            <CardContent className="p-5">
              <h3 className="text-base font-semibold text-slate-100 mb-4">
                {t("system.organizationsByPlan")}
              </h3>
              <div className="flex items-center gap-4">
                <div className="relative h-56 flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={PLAN_DATA}
                        dataKey="value"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={2}
                        stroke="none"
                      >
                        {PLAN_DATA.map((d) => (
                          <Cell key={d.name} fill={d.color} />
                        ))}
                      </Pie>
                      <RTooltip
                        contentStyle={{
                          background: "#0f172a",
                          border: "1px solid #334155",
                          borderRadius: 8,
                          color: "#e2e8f0",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <div className="text-2xl font-bold text-slate-100">24</div>
                    <div className="text-[11px] uppercase tracking-wider text-slate-400">
                      {t("system.organizations.title")}
                    </div>
                  </div>
                </div>
                <ul className="space-y-2 text-sm">
                  {PLAN_DATA.map((p) => (
                    <li key={p.name} className="flex items-center gap-2 text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
                      <span className="font-medium">{p.name}</span>
                      <span className="text-slate-500">· {p.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Row 4 — Health + Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <Card className="lg:col-span-2 bg-slate-900 border-slate-800">
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold text-slate-100">
                  {t("system.systemHealth")}
                </h3>
                <Badge
                  className={cn(
                    "border",
                    healthBad
                      ? "bg-red-500/15 text-red-300 border-red-500/40"
                      : "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
                  )}
                >
                  {healthBad ? (
                    <AlertCircle className="h-3 w-3 mr-1" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                  )}
                  {healthBad ? t("system.issuesDetected") : t("system.allSystemsOperational")}
                </Badge>
              </div>
              <ul className="space-y-2.5">
                {HEALTH_SERVICES.map((s) => (
                  <li
                    key={s.name}
                    className="flex items-center justify-between text-sm border-b border-slate-800/60 pb-2 last:border-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={cn(
                          "h-2 w-2 rounded-full shrink-0",
                          s.status === "operational" && "bg-emerald-500",
                          s.status === "degraded" && "bg-amber-500",
                          s.status === "down" && "bg-red-500",
                        )}
                      />
                      <span className="text-slate-200 truncate">{s.name}</span>
                      <span
                        className={cn(
                          "text-xs",
                          s.status === "operational" && "text-emerald-400",
                          s.status === "degraded" && "text-amber-400",
                          s.status === "down" && "text-red-400",
                        )}
                      >
                        — {t(`system.${s.status}`)}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 tabular-nums">{s.detail}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 text-xs text-slate-500">
                {t("system.lastChecked", { n: 30 })}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-3 bg-slate-900 border-slate-800">
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold text-slate-100">
                  {t("system.recentSystemActivity")}
                </h3>
                <button
                  type="button"
                  onClick={() => navigate({ to: "/system/audit" })}
                  className="text-sm text-indigo-400 hover:text-indigo-300 hover:underline"
                >
                  {t("system.viewAll")}
                </button>
              </div>
              <ul className="space-y-3.5">
                {EVENTS.map((e, i) => {
                  const clickable = e.type === "security";
                  return (
                    <li
                      key={i}
                      className={cn(
                        "flex items-start gap-3 rounded-md -mx-2 px-2 py-1",
                        clickable && "cursor-pointer hover:bg-slate-800/40",
                      )}
                      onClick={clickable ? () => navigate({ to: "/system/sessions" }) : undefined}
                    >
                      <span
                        className={cn("mt-1.5 h-2 w-2 rounded-full shrink-0", EVENT_DOT[e.type])}
                      />
                      <div className="flex-1 min-w-0">
                        <div
                          className={cn(
                            "text-sm font-medium",
                            clickable ? "text-indigo-300 hover:underline" : "text-slate-100",
                          )}
                        >
                          {t(e.actionKey, e.actionVars)}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {t(e.detailKey, e.detailVars)}
                        </div>
                      </div>
                      <span className="text-xs text-slate-500 whitespace-nowrap">
                        {t(e.timeKey)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </TooltipProvider>
  );
}

function KpiCard({
  borderClass,
  icon,
  value,
  label,
  sub,
  extra,
}: {
  borderClass: string;
  icon: React.ReactNode;
  value: number | string;
  label: string;
  sub?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return (
    <Card className={cn("bg-slate-900 border-slate-800 border-l-4 w-full", borderClass)}>
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-3xl font-bold text-slate-100 tabular-nums">{value}</div>
            <div className="text-sm text-slate-400 mt-1">{label}</div>
          </div>
          <div className="rounded-lg bg-slate-800/60 p-2">{icon}</div>
        </div>
        {sub && <div className="mt-3 text-xs">{sub}</div>}
        {extra}
      </CardContent>
    </Card>
  );
}

function OwnerBar({
  name,
  count,
  pct,
  color,
}: {
  name: string;
  count: number;
  pct: number;
  color: string;
}) {
  return (
    <div className="text-[11px] text-slate-400">
      <div className="flex justify-between mb-0.5">
        <span className="truncate">{name}</span>
        <span className="tabular-nums">{count}</span>
      </div>
      <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
        <div className={cn("h-full", color)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function PlanBadge({ plan }: { plan: Plan }) {
  const styles: Record<Plan, string> = {
    Basic: "bg-slate-700/40 text-slate-300 border-slate-600",
    Pro: "bg-indigo-500/15 text-indigo-300 border-indigo-500/40",
    Enterprise: "bg-purple-500/15 text-purple-300 border-purple-500/40",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium",
        styles[plan],
      )}
    >
      {plan}
    </span>
  );
}

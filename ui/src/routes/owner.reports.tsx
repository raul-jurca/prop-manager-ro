import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
} from "recharts";
import { TrendingUp, FileDown, Wallet, CalendarCheck, Receipt } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

import { useAuth } from "@/lib/auth-context";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/owner/reports")({
  component: OwnerReportsPage,
});

function ReportsPageSkeleton() {
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-96" />
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-4 rounded" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-7 w-28" />
              <Skeleton className="h-3 w-36 mt-2" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-5 w-48" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-[260px] w-full" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Transactions table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-8 w-28" />
        </CardHeader>
        <CardContent className="p-0">
          <div className="px-6 py-3 border-b grid grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-4 w-20" />
            ))}
          </div>
          {Array.from({ length: 6 }).map((_, r) => (
            <div
              key={r}
              className="px-6 py-4 border-b last:border-b-0 grid grid-cols-5 gap-4 items-center"
            >
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-16 justify-self-end" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

type TxStatus = "paid" | "pending" | "refunded";
type TxType = "booking" | "cancellation";
type MonthKey =
  | "jan"
  | "feb"
  | "mar"
  | "apr"
  | "may"
  | "jun"
  | "jul"
  | "aug"
  | "sep"
  | "oct"
  | "nov"
  | "dec";

interface Transaction {
  id: string;
  day: number;
  monthKey: MonthKey;
  year: number;
  property: string;
  type: TxType;
  amount: number;
  status: TxStatus;
}

const TRANSACTIONS: Transaction[] = [
  {
    id: "t-1",
    day: 15,
    monthKey: "jun",
    year: 2025,
    property: "Vila Oana - Poiana Brașov",
    type: "booking",
    amount: 2450,
    status: "paid",
  },
  {
    id: "t-2",
    day: 14,
    monthKey: "jun",
    year: 2025,
    property: "Apartament Centrul Vechi",
    type: "booking",
    amount: 890,
    status: "paid",
  },
  {
    id: "t-3",
    day: 13,
    monthKey: "jun",
    year: 2025,
    property: "Studio Herastrău",
    type: "booking",
    amount: 560,
    status: "pending",
  },
  {
    id: "t-4",
    day: 12,
    monthKey: "jun",
    year: 2025,
    property: "Vila Oana - Poiana Brașov",
    type: "cancellation",
    amount: 2450,
    status: "refunded",
  },
  {
    id: "t-5",
    day: 10,
    monthKey: "jun",
    year: 2025,
    property: "Apartament Centrul Vechi",
    type: "booking",
    amount: 1200,
    status: "paid",
  },
  {
    id: "t-6",
    day: 8,
    monthKey: "jun",
    year: 2025,
    property: "Casa Sibiu - Piața Mare",
    type: "booking",
    amount: 1800,
    status: "pending",
  },
  {
    id: "t-7",
    day: 5,
    monthKey: "jun",
    year: 2025,
    property: "Vila Oana - Poiana Brașov",
    type: "booking",
    amount: 320,
    status: "paid",
  },
  {
    id: "t-8",
    day: 3,
    monthKey: "jun",
    year: 2025,
    property: "Studio Herastrău",
    type: "booking",
    amount: 480,
    status: "paid",
  },
];

const CHART_MONTHS: MonthKey[] = ["jan", "feb", "mar", "apr", "may", "jun"];
const REVENUE_VALUES = [8200, 7400, 9100, 10500, 11800, 12450];
const OCCUPANCY_VALUES = [58, 52, 65, 70, 74, 78];

const ronFormatter = new Intl.NumberFormat("ro-RO");

function StatusBadge({ status }: { status: TxStatus }) {
  const { t } = useTranslation();
  const label = t(`reports.txStatus.${status}`);
  switch (status) {
    case "paid":
      return (
        <Badge variant="default" className="bg-emerald-600 hover:bg-emerald-600/80 text-white">
          {label}
        </Badge>
      );
    case "pending":
      return (
        <Badge variant="default" className="bg-amber-500 hover:bg-amber-500/80 text-white">
          {label}
        </Badge>
      );
    case "refunded":
      return <Badge variant="destructive">{label}</Badge>;
    default:
      return <Badge variant="outline">{label}</Badge>;
  }
}

function OwnerReportsPage() {
  const { t } = useTranslation();
  const { role } = useAuth();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const tm = setTimeout(() => setIsLoading(false), 250);
    return () => clearTimeout(tm);
  }, []);

  const revenueData = useMemo(
    () =>
      CHART_MONTHS.map((m, i) => ({
        month: t(`reports.monthsShort.${m}`),
        value: REVENUE_VALUES[i],
      })),
    [t],
  );
  const occupancyData = useMemo(
    () =>
      CHART_MONTHS.map((m, i) => ({
        month: t(`reports.monthsShort.${m}`),
        value: OCCUPANCY_VALUES[i],
      })),
    [t],
  );

  const totalRevenue = useMemo(() => REVENUE_VALUES.reduce((sum, v) => sum + v, 0), []);

  const avgBooking = useMemo(() => Math.round(totalRevenue / 14), [totalRevenue]);

  const formatTxDate = (tx: Transaction) =>
    `${String(tx.day).padStart(2, "0")} ${t(`reports.monthsShort.${tx.monthKey}`)} ${tx.year}`;

  if (isLoading) {
    return <ReportsPageSkeleton />;
  }

  if (role !== "OWNER") {
    return (
      <EmptyState
        title={t("common.accessRestricted")}
        description={t("common.accessRestrictedOwner")}
        action={
          <Button variant="outline" onClick={() => navigate({ to: "/" })}>
            {t("common.backToDashboard")}
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("reports.title")}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">{t("reports.subtitle")}</p>
      </div>

      {/* Section 1 — Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("reports.revenueThisMonth")}
            </CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">
              {ronFormatter.format(12450)} RON
            </div>
            <div className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-300 mt-1">
              <TrendingUp className="h-3 w-3" />
              <span>{t("reports.revenueChange")}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("reports.revenueThisYear")}
            </CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">
              {ronFormatter.format(89320)} RON
            </div>
            <p className="text-xs text-muted-foreground mt-1">{t("reports.totalAccumulated")}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("reports.bookingsThisMonth")}
            </CardTitle>
            <CalendarCheck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">14</div>
            <p className="text-xs text-muted-foreground mt-1">{t("reports.fromAllProperties")}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("reports.averageBookingValue")}
            </CardTitle>
            <Receipt className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">
              {ronFormatter.format(avgBooking)} RON
            </div>
            <p className="text-xs text-muted-foreground mt-1">{t("reports.monthlyAverage")}</p>
          </CardContent>
        </Card>
      </div>

      {/* Section 2 & 3 — Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Revenue Bar Chart */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("reports.revenueChart")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => `${v / 1000}k`}
                  />
                  <Tooltip
                    cursor={{ fill: "hsl(var(--muted))", opacity: 1.8 }}
                    contentStyle={{
                      backgroundColor: "hsl(var(--background))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "0.5rem",
                      fontSize: 12,
                    }}
                    formatter={(value: number) => [
                      `${ronFormatter.format(value)} RON`,
                      t("reports.tooltipRevenue"),
                    ]}
                  />
                  <Bar dataKey="value" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Occupancy Line Chart */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("reports.occupancyChart")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={occupancyData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => `${v}%`}
                    domain={[0, 100]}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--background))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "0.5rem",
                      fontSize: 12,
                    }}
                    formatter={(value: number) => [`${value}%`, t("reports.tooltipOccupancy")]}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#14b8a6"
                    strokeWidth={3}
                    dot={{ r: 4, fill: "#14b8a6", strokeWidth: 2, stroke: "#fff" }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Section 4 — Transactions Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">{t("reports.recentTransactions")}</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              toast.info(t("reports.exportPending"), {
                description: t("reports.exportPendingDesc"),
              });
            }}
          >
            <FileDown className="h-4 w-4 mr-2" />
            {t("reports.exportPdf")}
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("reports.table.date")}</TableHead>
                  <TableHead>{t("reports.table.property")}</TableHead>
                  <TableHead>{t("reports.table.type")}</TableHead>
                  <TableHead className="text-right">{t("reports.table.amount")}</TableHead>
                  <TableHead>{t("common.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {TRANSACTIONS.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                      {formatTxDate(tx)}
                    </TableCell>
                    <TableCell className="font-medium text-sm max-w-[200px] truncate">
                      {tx.property}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {t(`reports.txType.${tx.type}`)}
                    </TableCell>
                    <TableCell className="text-right text-sm font-medium tabular-nums">
                      {ronFormatter.format(tx.amount)} RON
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={tx.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

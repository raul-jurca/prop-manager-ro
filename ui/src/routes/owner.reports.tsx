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
import {
  TrendingDown,
  TrendingUp,
  FileDown,
  Wallet,
  CalendarCheck,
  Receipt,
  type LucideIcon,
} from "lucide-react";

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
import { KpiSkeletons, TableSkeleton } from "@/components/ui/loading-skeletons";
import { QueryErrorState } from "@/components/shared/query-error-state";

import { useAuth } from "@/lib/auth-context";
import { useBookings, useLatestBookings } from "@/hooks/queries/use-bookings";
import { useOccupancyReport, useRevenueReport } from "@/hooks/queries/use-reports";
import { monthRange, toYmd } from "@/lib/booking-calendar";
import { formatAmount } from "@/lib/format-amount";
import { formatDate } from "@/lib/format-date";
import { retryFailed } from "@/lib/query-retry";
import { cn } from "@/lib/utils";
import {
  aggregateMonthly,
  averageBookingValue,
  chartRows,
  lastMonthsRange,
  monthRevenue,
  signedPct,
  sumFrom,
  transactionRow,
  type TransactionStatus,
} from "@/lib/report-months";

export const Route = createFileRoute("/owner/reports")({
  component: OwnerReportsPage,
});

/** Months on the charts (decision 15: the last 6 calendar months, this one included). */
const CHART_MONTH_COUNT = 6;
/** Rows of the "recent transactions" table. */
const TRANSACTION_COUNT = 10;
/** The API's page-size cap: the "this month" cards read every stay of the month in one page. */
const MONTH_BOOKINGS_LIMIT = 100;

function StatusBadge({ status }: { status: TransactionStatus }) {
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
  const { t, i18n } = useTranslation();
  const { currentUser, organization, role } = useAuth();
  const navigate = useNavigate();
  const orgId = organization?.id ?? currentUser.organization_id;

  const today = useMemo(() => new Date(), []);
  const todayYmd = toYmd(today);
  const chartRange = useMemo(() => lastMonthsRange(CHART_MONTH_COUNT, today), [today]);
  const yearStart = `${today.getFullYear()}-01-01`;
  // One revenue read serves the charts and "revenue this year": from the earlier of the two starts.
  const revenueRange = useMemo(
    () => ({
      from: chartRange.from < yearStart ? chartRange.from : yearStart,
      to: chartRange.to,
    }),
    [chartRange, yearStart],
  );
  const thisMonth = useMemo(() => monthRange(today.getFullYear(), today.getMonth()), [today]);

  const revenueQuery = useRevenueReport(orgId, revenueRange);
  const occupancyQuery = useOccupancyReport(orgId, chartRange);
  const monthBookingsQuery = useBookings({
    ...thisMonth,
    status: "CONFIRMED",
    limit: MONTH_BOOKINGS_LIMIT,
  });
  // Stays that started by today (future check-ins are not transactions yet), newest first.
  const latestQuery = useLatestBookings(chartRange, TRANSACTION_COUNT);

  const revenueMonths = useMemo(
    () =>
      aggregateMonthly(
        (revenueQuery.data?.series ?? []).filter((p) => p.date >= chartRange.from),
        "sum",
      ),
    [revenueQuery.data, chartRange],
  );
  const occupancyMonths = useMemo(
    () => aggregateMonthly(occupancyQuery.data?.series ?? [], "mean"),
    [occupancyQuery.data],
  );
  const monthLabel = (key: string) => t(`reports.monthsShort.${key}`);
  const revenueData = chartRows(revenueMonths, monthLabel);
  const occupancyData = chartRows(occupancyMonths, monthLabel);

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

  const renderCards = () => {
    if (revenueQuery.isError || monthBookingsQuery.isError) {
      return <QueryErrorState onRetry={retryFailed(revenueQuery, monthBookingsQuery)} />;
    }
    if (revenueQuery.isPending || monthBookingsQuery.isPending) {
      return <KpiSkeletons count={4} cols="sm:grid-cols-2 lg:grid-cols-4" />;
    }
    const currency = revenueQuery.data.currency;
    const month = monthRevenue(revenueQuery.data.series, today);
    const monthBookings = monthBookingsQuery.data;
    const change = month.changePct;
    const ChangeIcon = change !== null && change < 0 ? TrendingDown : TrendingUp;
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <ReportCard
          title={t("reports.revenueThisMonth")}
          icon={Wallet}
          value={formatAmount(month.current, currency)}
          trend={
            change !== null && (
              <div
                className={cn(
                  "flex items-center gap-1 text-xs mt-1",
                  change < 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-300",
                )}
              >
                <ChangeIcon className="h-3 w-3" />
                <span>{t("reports.revenueChangeVsLastMonth", { value: signedPct(change) })}</span>
              </div>
            )
          }
        />
        <ReportCard
          title={t("reports.revenueThisYear")}
          icon={Wallet}
          value={formatAmount(sumFrom(revenueQuery.data.series, yearStart), currency)}
          hint={t("reports.totalAccumulated")}
        />
        <ReportCard
          title={t("reports.bookingsThisMonth")}
          icon={CalendarCheck}
          value={String(monthBookings.meta.total)}
          hint={t("reports.fromAllProperties")}
        />
        <ReportCard
          title={t("reports.averageBookingValue")}
          icon={Receipt}
          value={formatAmount(
            averageBookingValue(monthBookings.data),
            monthBookings.data[0]?.currency ?? currency,
          )}
          hint={t("reports.monthlyAverage")}
        />
      </div>
    );
  };

  const renderCharts = () => {
    if (revenueQuery.isError || occupancyQuery.isError) {
      return <QueryErrorState onRetry={retryFailed(revenueQuery, occupancyQuery)} />;
    }
    if (revenueQuery.isPending || occupancyQuery.isPending) {
      return (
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
      );
    }
    return (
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
                      formatAmount(value, revenueQuery.data.currency),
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
    );
  };

  const renderTransactions = () => {
    if (latestQuery.isError) return <QueryErrorState onRetry={() => void latestQuery.refetch()} />;
    if (latestQuery.isPending) return <TableSkeleton columns={5} rows={6} />;
    if (latestQuery.data.length === 0) {
      return <EmptyState title={t("reports.noTransactions")} />;
    }
    return (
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
            {latestQuery.data.map((booking) => {
              const row = transactionRow(booking, todayYmd);
              return (
                <TableRow key={booking.id}>
                  <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                    {formatDate(booking.check_in, i18n.language)}
                  </TableCell>
                  <TableCell className="font-medium text-sm max-w-[200px] truncate">
                    {booking.property_name}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {t(`reports.txType.${row.type}`)}
                  </TableCell>
                  <TableCell className="text-right text-sm font-medium tabular-nums">
                    {formatAmount(booking.total_amount, booking.currency)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={row.status} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    );
  };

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
      {renderCards()}

      {/* Section 2 & 3 — Charts */}
      {renderCharts()}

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
        <CardContent className="p-0">{renderTransactions()}</CardContent>
      </Card>
    </div>
  );
}

function ReportCard({
  title,
  icon: Icon,
  value,
  hint,
  trend,
}: {
  title: string;
  icon: LucideIcon;
  value: string;
  hint?: string;
  trend?: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold text-foreground">{value}</div>
        {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
        {trend}
      </CardContent>
    </Card>
  );
}

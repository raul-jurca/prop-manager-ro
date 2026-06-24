import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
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
            <div key={r} className="px-6 py-4 border-b last:border-b-0 grid grid-cols-5 gap-4 items-center">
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

const REVENUE_DATA = [
  { month: "Ian", value: 8200 },
  { month: "Feb", value: 7400 },
  { month: "Mar", value: 9100 },
  { month: "Apr", value: 10500 },
  { month: "Mai", value: 11800 },
  { month: "Iun", value: 12450 },
];

const OCCUPANCY_DATA = [
  { month: "Ian", value: 58 },
  { month: "Feb", value: 52 },
  { month: "Mar", value: 65 },
  { month: "Apr", value: 70 },
  { month: "Mai", value: 74 },
  { month: "Iun", value: 78 },
];

interface Transaction {
  id: string;
  date: string;
  property: string;
  type: string;
  amount: number;
  status: "Plătit" | "În așteptare" | "Returnat";
}

const TRANSACTIONS: Transaction[] = [
  { id: "t-1", date: "15 Iun 2025", property: "Vila Oana - Poiana Brașov", type: "Rezervare", amount: 2450, status: "Plătit" },
  { id: "t-2", date: "14 Iun 2025", property: "Apartament Centrul Vechi", type: "Rezervare", amount: 890, status: "Plătit" },
  { id: "t-3", date: "13 Iun 2025", property: "Studio Herastrău", type: "Rezervare", amount: 560, status: "În așteptare" },
  { id: "t-4", date: "12 Iun 2025", property: "Vila Oana - Poiana Brașov", type: "Anulare", amount: 2450, status: "Returnat" },
  { id: "t-5", date: "10 Iun 2025", property: "Apartament Centrul Vechi", type: "Rezervare", amount: 1200, status: "Plătit" },
  { id: "t-6", date: "08 Iun 2025", property: "Casa Sibiu - Piața Mare", type: "Rezervare", amount: 1800, status: "În așteptare" },
  { id: "t-7", date: "05 Iun 2025", property: "Vila Oana - Poiana Brașov", type: "Rezervare", amount: 320.000, status: "Plătit" },
  { id: "t-8", date: "03 Iun 2025", property: "Studio Herastrău", type: "Rezervare", amount: 480, status: "Plătit" },
];

const ronFormatter = new Intl.NumberFormat("ro-RO");

function getStatusBadge(status: Transaction["status"]) {
  switch (status) {
    case "Plătit":
      return (
        <Badge variant="default" className="bg-emerald-600 hover:bg-emerald-600/80 text-white">
          Plătit
        </Badge>
      );
    case "În așteptare":
      return (
        <Badge variant="default" className="bg-amber-500 hover:bg-amber-500/80 text-white">
          În așteptare
        </Badge>
      );
    case "Returnat":
      return <Badge variant="destructive">Returnat</Badge>;
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

function OwnerReportsPage() {
  const { role } = useAuth();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setIsLoading(false), 250);
    return () => clearTimeout(t);
  }, []);

  const totalRevenue = useMemo(
    () => REVENUE_DATA.reduce((sum, d) => sum + d.value, 0),
    [],
  );

  const avgBooking = useMemo(
    () => Math.round(totalRevenue / 14),
    [totalRevenue],
  );

  if (isLoading) {
    return <ReportsPageSkeleton />;
  }

  if (role !== "OWNER") {
    return (
      <EmptyState
        title="Acces restricționat"
        description="Această pagină este disponibilă doar pentru rolul Proprietar."
        action={
          <Button variant="outline" onClick={() => navigate({ to: "/" })}>
            Înapoi la panou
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
          Venituri & Rapoarte
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Urmărește performanța financiară a proprietăților tale.
        </p>
      </div>

      {/* Section 1 — Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Venituri luna aceasta
            </CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">
              {ronFormatter.format(12450)} RON
            </div>
            <div className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-300 mt-1">
              <TrendingUp className="h-3 w-3" />
              <span>+18% față de luna trecută</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Venituri anul acesta
            </CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">
              {ronFormatter.format(89320)} RON
            </div>
            <p className="text-xs text-muted-foreground mt-1">Total acumulat</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Număr rezervări luna aceasta
            </CardTitle>
            <CalendarCheck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">14</div>
            <p className="text-xs text-muted-foreground mt-1">Din toate proprietățile</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Valoare medie rezervare
            </CardTitle>
            <Receipt className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-foreground">
              {ronFormatter.format(avgBooking)} RON
            </div>
            <p className="text-xs text-muted-foreground mt-1">Medie lunară</p>
          </CardContent>
        </Card>
      </div>

      {/* Section 2 & 3 — Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Revenue Bar Chart */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Evoluție venituri (RON)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={REVENUE_DATA} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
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
                    formatter={(value: number) => [`${ronFormatter.format(value)} RON`, "Venituri"]}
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
            <CardTitle className="text-base">Grad ocupare (%)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={OCCUPANCY_DATA} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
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
                    formatter={(value: number) => [`${value}%`, "Ocupare"]}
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
          <CardTitle className="text-base">Tranzacții recente</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              toast.info("Raportul se generează...", {
                description: "Vei fi notificat când este gata.",
              });
            }}
          >
            <FileDown className="h-4 w-4 mr-2" />
            Exportă PDF
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Proprietate</TableHead>
                  <TableHead>Tip</TableHead>
                  <TableHead className="text-right">Sumă</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {TRANSACTIONS.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                      {t.date}
                    </TableCell>
                    <TableCell className="font-medium text-sm max-w-[200px] truncate">
                      {t.property}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{t.type}</TableCell>
                    <TableCell className="text-right text-sm font-medium tabular-nums">
                      {ronFormatter.format(t.amount)} RON
                    </TableCell>
                    <TableCell>{getStatusBadge(t.status)}</TableCell>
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

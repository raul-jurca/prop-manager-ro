import { useMemo, useState } from "react";
import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { toast } from "sonner";
import { Building2, CalendarIcon, LogIn, Pencil, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { useAuth } from "@/lib/auth-context";
import { users, properties, listings } from "@/data/mockData";

export const Route = createFileRoute("/admin/organizations")({
  component: OrganizationsPage,
});

type OrgPlan = "Basic" | "Pro" | "Enterprise";
type OrgStatus = "ACTIVE" | "SUSPENDED" | "TRIAL";
type BillingStatus = "CURRENT" | "OVERDUE";

interface OrgRow {
  id: string;
  name: string;
  cui: string;
  address: string;
  email: string;
  phone: string;
  website?: string;
  plan: OrgPlan;
  status: OrgStatus;
  createdAt: string;
  renewalAt: string;
  billingStatus: BillingStatus;
  billingNotes: string;
}

const INITIAL_ORGS: OrgRow[] = [
  {
    id: "org-1",
    name: "Vila Oana SRL",
    cui: "RO12345678",
    address: "Str. Postăvarul 5, Brașov",
    email: "contact@vilaoana.ro",
    phone: "+40 268 555 010",
    website: "https://vilaoana.ro",
    plan: "Pro",
    status: "ACTIVE",
    createdAt: "2024-09-12",
    renewalAt: "2025-09-12",
    billingStatus: "CURRENT",
    billingNotes: "Plată automată cu card.",
  },
  {
    id: "org-2",
    name: "Sunset Apartments SRL",
    cui: "RO87654321",
    address: "Bd. Unirii 23, București",
    email: "office@sunsetapartments.ro",
    phone: "+40 21 555 200",
    website: "https://sunsetapartments.ro",
    plan: "Enterprise",
    status: "ACTIVE",
    createdAt: "2023-04-02",
    renewalAt: "2025-08-01",
    billingStatus: "CURRENT",
    billingNotes: "Factură lunară emisă pe 1.",
  },
  {
    id: "org-3",
    name: "Carpathian Stays SA",
    cui: "RO22113344",
    address: "Str. Brad 14, Predeal",
    email: "hello@carpathianstays.ro",
    phone: "+40 268 555 333",
    plan: "Basic",
    status: "TRIAL",
    createdAt: "2025-04-22",
    renewalAt: "2025-06-22",
    billingStatus: "CURRENT",
    billingNotes: "Trial 60 zile.",
  },
  {
    id: "org-4",
    name: "Marea Neagră Rentals SRL",
    cui: "RO55667788",
    address: "Str. Faleza Nord 12, Constanța",
    email: "rezervari@mnrentals.ro",
    phone: "+40 241 555 770",
    plan: "Pro",
    status: "SUSPENDED",
    createdAt: "2024-01-18",
    renewalAt: "2025-01-18",
    billingStatus: "OVERDUE",
    billingNotes: "Suspendat pentru factură neachitată din 02/2025.",
  },
];

const PLAN_BADGE: Record<OrgPlan, string> = {
  Basic: "bg-slate-100 dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:bg-slate-100",
  Pro: "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100",
  Enterprise:
    "bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 hover:bg-purple-100",
};

const STATUS_BADGE: Record<OrgStatus, string> = {
  ACTIVE: "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 hover:bg-green-100",
  SUSPENDED: "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 hover:bg-red-100",
  TRIAL: "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100",
};

const CUI_RE = /^(RO)?\d{2,10}$/i;

const emptyOrg = (): OrgRow => ({
  id: `org-${Date.now()}`,
  name: "",
  cui: "",
  address: "",
  email: "",
  phone: "",
  website: "",
  plan: "Basic",
  status: "TRIAL",
  createdAt: new Date().toISOString().slice(0, 10),
  renewalAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 60).toISOString().slice(0, 10),
  billingStatus: "CURRENT",
  billingNotes: "",
});

function OrganizationsPage() {
  const { t } = useTranslation();
  const { role, startImpersonation } = useAuth();
  const [orgs, setOrgs] = useState<OrgRow[]>(INITIAL_ORGS);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [planFilter, setPlanFilter] = useState<string>("ALL");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<OrgRow | null>(null);

  const [impersonateTarget, setImpersonateTarget] = useState<OrgRow | null>(null);

  const filtered = useMemo(() => {
    return orgs.filter((o) => {
      if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
      if (planFilter !== "ALL" && o.plan !== planFilter) return false;
      if (search) {
        const s = search.toLowerCase();
        if (
          !o.name.toLowerCase().includes(s) &&
          !o.cui.toLowerCase().includes(s) &&
          !o.email.toLowerCase().includes(s)
        )
          return false;
      }
      return true;
    });
  }, [orgs, search, statusFilter, planFilter]);

  if (role !== "SYSTEM_ADMINISTRATOR") {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          {t("adminOrgs.restricted")}
          <div className="mt-4">
            <Button asChild variant="outline">
              <Link to="/">{t("adminOrgs.backToDashboard")}</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const countUsers = (orgId: string) => users.filter((u) => u.organization_id === orgId).length;
  const countProperties = (orgId: string) =>
    properties.filter((p) => p.organization_id === orgId).length;
  const countLiveListings = (orgId: string) => {
    const propIds = new Set(properties.filter((p) => p.organization_id === orgId).map((p) => p.id));
    return listings.filter((l) => propIds.has(l.property_id) && l.status === "LIVE").length;
  };

  const openAdd = () => {
    setEditing(emptyOrg());
    setDialogOpen(true);
  };
  const openEdit = (o: OrgRow) => {
    setEditing({ ...o });
    setDialogOpen(true);
  };

  const handleSave = (o: OrgRow) => {
    if (!o.name.trim()) return toast.error(t("adminOrgs.validation.nameRequired"));
    if (!CUI_RE.test(o.cui.trim())) return toast.error(t("adminOrgs.validation.invalidCui"));
    if (!o.email.includes("@")) return toast.error(t("adminOrgs.validation.invalidEmail"));
    setOrgs((prev) => {
      const exists = prev.some((x) => x.id === o.id);
      if (exists) return prev.map((x) => (x.id === o.id ? o : x));
      return [o, ...prev];
    });
    setDialogOpen(false);
    setEditing(null);
    toast.success(t("adminOrgs.saved"));
  };

  const toggleStatus = (o: OrgRow) => {
    setOrgs((prev) =>
      prev.map((x) =>
        x.id === o.id ? { ...x, status: x.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" } : x,
      ),
    );
    toast.success(o.status === "ACTIVE" ? t("adminOrgs.suspended") : t("adminOrgs.activated"));
  };

  const confirmImpersonate = () => {
    if (!impersonateTarget) return;
    startImpersonation({ id: impersonateTarget.id, name: impersonateTarget.name });
    toast.success(t("adminOrgs.impersonate.toast", { name: impersonateTarget.name }));
    setImpersonateTarget(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("adminOrgs.title")}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">{t("adminOrgs.subtitle")}</p>
        </div>
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" />
          {t("adminOrgs.addOrg")}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("adminOrgs.filters")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1 flex-1 min-w-[220px]">
              <Label className="text-xs text-muted-foreground">{t("adminOrgs.search")}</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("adminOrgs.searchPlaceholder")}
                  className="pl-8"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t("adminOrgs.status")}</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-9 w-[170px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("adminOrgs.all")}</SelectItem>
                  <SelectItem value="ACTIVE">{t("adminOrgs.statusLabel.ACTIVE")}</SelectItem>
                  <SelectItem value="SUSPENDED">{t("adminOrgs.statusLabel.SUSPENDED")}</SelectItem>
                  <SelectItem value="TRIAL">{t("adminOrgs.statusLabel.TRIAL")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t("adminOrgs.plan")}</Label>
              <Select value={planFilter} onValueChange={setPlanFilter}>
                <SelectTrigger className="h-9 w-[170px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("adminOrgs.all")}</SelectItem>
                  <SelectItem value="Basic">Basic</SelectItem>
                  <SelectItem value="Pro">Pro</SelectItem>
                  <SelectItem value="Enterprise">Enterprise</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="ml-auto text-sm text-muted-foreground">
              {t("adminOrgs.countOf", { shown: filtered.length, total: orgs.length })}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("adminOrgs.listTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminOrgs.table.organization")}</TableHead>
                <TableHead>{t("adminOrgs.table.cui")}</TableHead>
                <TableHead>{t("adminOrgs.table.plan")}</TableHead>
                <TableHead>{t("adminOrgs.table.users")}</TableHead>
                <TableHead>{t("adminOrgs.table.properties")}</TableHead>
                <TableHead>{t("adminOrgs.table.status")}</TableHead>
                <TableHead>{t("adminOrgs.table.createdAt")}</TableHead>
                <TableHead className="text-right">{t("adminOrgs.table.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-sm text-muted-foreground py-8">
                    {t("adminOrgs.noMatch")}
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="h-8 w-8 rounded-md bg-muted flex items-center justify-center">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div>
                        <div className="font-medium text-foreground">{o.name}</div>
                        <div className="text-xs text-muted-foreground">{o.email}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm font-mono">{o.cui}</TableCell>
                  <TableCell>
                    <Badge className={PLAN_BADGE[o.plan]}>{o.plan}</Badge>
                  </TableCell>
                  <TableCell className="text-sm">{countUsers(o.id)}</TableCell>
                  <TableCell className="text-sm">{countProperties(o.id)}</TableCell>
                  <TableCell>
                    <Badge className={STATUS_BADGE[o.status]}>
                      {t(`adminOrgs.statusLabel.${o.status}`)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                    {format(new Date(o.createdAt), "dd MMM yyyy")}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => openEdit(o)}>
                        <Pencil className="h-3.5 w-3.5" />
                        {t("adminOrgs.edit")}
                      </Button>
                      {o.status === "ACTIVE" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50 hover:text-red-800"
                          onClick={() => toggleStatus(o)}
                        >
                          {t("adminOrgs.suspend")}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          className="bg-green-600 hover:bg-green-700 text-white"
                          onClick={() => toggleStatus(o)}
                        >
                          {t("adminOrgs.activate")}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-amber-400 text-amber-800 dark:text-amber-200 hover:bg-amber-50"
                        onClick={() => setImpersonateTarget(o)}
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        {t("adminOrgs.enterAsSuper")}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <AlertDialog
        open={!!impersonateTarget}
        onOpenChange={(open) => !open && setImpersonateTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminOrgs.impersonate.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("adminOrgs.impersonate.description", { name: impersonateTarget?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("adminOrgs.impersonate.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-amber-600 hover:bg-amber-700"
              onClick={confirmImpersonate}
            >
              {t("adminOrgs.impersonate.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {editing && (
        <OrgDialog
          open={dialogOpen}
          onOpenChange={(v) => {
            setDialogOpen(v);
            if (!v) setEditing(null);
          }}
          value={editing}
          onChange={setEditing}
          onSave={handleSave}
          stats={{
            properties: countProperties(editing.id),
            users: countUsers(editing.id),
            liveListings: countLiveListings(editing.id),
          }}
        />
      )}
    </div>
  );
}

interface OrgDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  value: OrgRow;
  onChange: (v: OrgRow) => void;
  onSave: (v: OrgRow) => void;
  stats: { properties: number; users: number; liveListings: number };
}

function OrgDialog({ open, onOpenChange, value, onChange, onSave, stats }: OrgDialogProps) {
  const { t } = useTranslation();
  const set = <K extends keyof OrgRow>(k: K, v: OrgRow[K]) => onChange({ ...value, [k]: v });

  const renewal = value.renewalAt ? new Date(value.renewalAt) : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            {value.name
              ? t("adminOrgs.editPrefix", { name: value.name })
              : t("adminOrgs.dialog.addTitle")}
          </DialogTitle>
          <DialogDescription>{t("adminOrgs.dialog.description")}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_260px] gap-6">
          <Tabs defaultValue="info">
            <TabsList className="grid grid-cols-4 w-full">
              <TabsTrigger value="info">{t("adminOrgs.dialog.tabs.info")}</TabsTrigger>
              <TabsTrigger value="billing">{t("adminOrgs.dialog.tabs.billing")}</TabsTrigger>
              <TabsTrigger value="users">{t("adminOrgs.dialog.tabs.users")}</TabsTrigger>
              <TabsTrigger value="settings">{t("adminOrgs.dialog.tabs.settings")}</TabsTrigger>
            </TabsList>

            <TabsContent value="info" className="space-y-3 pt-4">
              <div className="space-y-1">
                <Label>{t("adminOrgs.dialog.name")}</Label>
                <Input value={value.name} onChange={(e) => set("name", e.target.value)} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>{t("adminOrgs.dialog.cui")}</Label>
                  <Input
                    value={value.cui}
                    onChange={(e) => set("cui", e.target.value)}
                    placeholder="RO12345678"
                  />
                  {value.cui && !CUI_RE.test(value.cui.trim()) && (
                    <p className="text-xs text-red-600">
                      {t("adminOrgs.validation.invalidCuiHint")}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label>{t("adminOrgs.dialog.phone")}</Label>
                  <Input value={value.phone} onChange={(e) => set("phone", e.target.value)} />
                </div>
              </div>
              <div className="space-y-1">
                <Label>{t("adminOrgs.dialog.address")}</Label>
                <Input value={value.address} onChange={(e) => set("address", e.target.value)} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>{t("adminOrgs.dialog.email")}</Label>
                  <Input
                    type="email"
                    value={value.email}
                    onChange={(e) => set("email", e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>{t("adminOrgs.dialog.website")}</Label>
                  <Input
                    type="url"
                    value={value.website ?? ""}
                    onChange={(e) => set("website", e.target.value)}
                    placeholder="https://"
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="billing" className="space-y-3 pt-4">
              <div className="space-y-1">
                <Label>{t("adminOrgs.dialog.planLabel")}</Label>
                <Select value={value.plan} onValueChange={(v) => set("plan", v as OrgPlan)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Basic">{t("adminOrgs.dialog.planBasic")}</SelectItem>
                    <SelectItem value="Pro">{t("adminOrgs.dialog.planPro")}</SelectItem>
                    <SelectItem value="Enterprise">
                      {t("adminOrgs.dialog.planEnterprise")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>{t("adminOrgs.dialog.renewalDate")}</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full h-9 justify-start text-left font-normal",
                          !renewal && "text-muted-foreground",
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {renewal ? format(renewal, "dd MMM yyyy") : t("adminOrgs.dialog.pickDate")}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={renewal}
                        onSelect={(d: Date | undefined) =>
                          set("renewalAt", d ? d.toISOString().slice(0, 10) : "")
                        }
                        className={cn("p-3 pointer-events-auto")}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="space-y-1">
                  <Label>{t("adminOrgs.dialog.billingStatus")}</Label>
                  <Select
                    value={value.billingStatus}
                    onValueChange={(v) => set("billingStatus", v as BillingStatus)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CURRENT">{t("adminOrgs.dialog.current")}</SelectItem>
                      <SelectItem value="OVERDUE">{t("adminOrgs.dialog.overdue")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label>{t("adminOrgs.dialog.billingNotes")}</Label>
                <Textarea
                  rows={4}
                  value={value.billingNotes}
                  onChange={(e) => set("billingNotes", e.target.value)}
                  placeholder={t("adminOrgs.dialog.billingNotesPh")}
                />
              </div>
            </TabsContent>

            <TabsContent value="users" className="pt-4">
              <UsersList orgId={value.id} />
            </TabsContent>

            <TabsContent value="settings" className="pt-4">
              <div className="space-y-1">
                <Label>{t("adminOrgs.dialog.orgStatus")}</Label>
                <Select value={value.status} onValueChange={(v) => set("status", v as OrgStatus)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ACTIVE">{t("adminOrgs.statusLabel.ACTIVE")}</SelectItem>
                    <SelectItem value="TRIAL">{t("adminOrgs.statusLabel.TRIAL")}</SelectItem>
                    <SelectItem value="SUSPENDED">
                      {t("adminOrgs.statusLabel.SUSPENDED")}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-2">
                  {t("adminOrgs.dialog.suspendHint")}
                </p>
              </div>
            </TabsContent>
          </Tabs>

          <div className="space-y-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{t("adminOrgs.dialog.statsTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <StatRow label={t("adminOrgs.dialog.totalProperties")} value={stats.properties} />
                <StatRow label={t("adminOrgs.dialog.totalUsers")} value={stats.users} />
                <StatRow label={t("adminOrgs.dialog.liveListings")} value={stats.liveListings} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{t("adminOrgs.dialog.currentPlan")}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                <Badge className={PLAN_BADGE[value.plan]}>{value.plan}</Badge>
                <div className="mt-2 text-xs text-muted-foreground">
                  {t("adminOrgs.dialog.renewal")}:{" "}
                  {value.renewalAt ? format(new Date(value.renewalAt), "dd MMM yyyy") : "—"}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("adminOrgs.dialog.cancel")}
          </Button>
          <Button onClick={() => onSave(value)}>{t("adminOrgs.dialog.save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StatRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold text-foreground">{value}</span>
    </div>
  );
}

function UsersList({ orgId }: { orgId: string }) {
  const { t } = useTranslation();
  const list = users.filter((u) => u.organization_id === orgId);
  if (list.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("adminOrgs.users.empty")}</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("adminOrgs.users.name")}</TableHead>
          <TableHead>{t("adminOrgs.users.email")}</TableHead>
          <TableHead>{t("adminOrgs.users.role")}</TableHead>
          <TableHead>{t("adminOrgs.users.status")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.map((u) => (
          <TableRow key={u.id}>
            <TableCell className="font-medium">{u.name}</TableCell>
            <TableCell className="text-muted-foreground">{u.email}</TableCell>
            <TableCell className="text-sm">{u.role}</TableCell>
            <TableCell>
              {u.status === "ACTIVE" ? (
                <Badge className="bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 hover:bg-green-100">
                  {t("adminOrgs.users.active")}
                </Badge>
              ) : (
                <Badge className="bg-gray-200 dark:bg-gray-800/50 text-gray-700 dark:text-gray-300 hover:bg-gray-200">
                  {t("adminOrgs.users.inactive")}
                </Badge>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

import { useMemo, useState } from "react";
import { useAppTranslation } from "@/hooks/use-app-translation";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Plus,
  Search,
  MoreHorizontal,
  AlertTriangle,
  Pencil,
  Eye,
  Trash2,
  ShieldOff,
  KeyRound,
  ScrollText,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
// Progress unused — replaced by inline bar in table
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LogoBrand } from "@/components/shared/logo-brand";
import { cn } from "@/lib/utils";
import { OrganizationFormDrawer } from "@/components/system/organization-form-drawer";
import {
  useOrganizations,
  useSaveOrganization,
  useUpdateOrganization,
  useDeleteOrganization,
} from "@/hooks/queries/use-organizations";
import { apiErrorMessage } from "@/lib/mutation-errors";
import type { SystemOrganization } from "@/types/organization.types";

export const Route = createFileRoute("/system/organizations")({
  component: OrganizationsPage,
});

type PlanFilter = "ALL" | "Basic" | "Pro" | "Enterprise";
type StatusFilter = "ALL" | "ACTIVE" | "SUSPENDED" | "PENDING";
type SortKey = "NAME_ASC" | "NAME_DESC" | "NEWEST" | "MOST_USERS" | "USAGE";

function OrganizationsPage() {
  const { t } = useAppTranslation();
  const navigate = useNavigate();
  const { data: orgsData } = useOrganizations();
  const orgs = useMemo(() => orgsData ?? [], [orgsData]);
  const saveOrg = useSaveOrganization();
  const updateOrg = useUpdateOrganization();
  const deleteOrg = useDeleteOrganization();

  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<PlanFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [sort, setSort] = useState<SortKey>("NAME_ASC");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<SystemOrganization | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<SystemOrganization | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState("");

  const filtered = useMemo(() => {
    let list = orgs;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (o) =>
          o.name.toLowerCase().includes(q) ||
          o.subdomain.toLowerCase().includes(q) ||
          o.cui.toLowerCase().includes(q),
      );
    }
    if (planFilter !== "ALL") list = list.filter((o) => o.plan === planFilter);
    if (statusFilter !== "ALL") list = list.filter((o) => o.status === statusFilter);
    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sort) {
        case "NAME_ASC":
          return a.name.localeCompare(b.name);
        case "NAME_DESC":
          return b.name.localeCompare(a.name);
        case "NEWEST":
          return b.createdAt.localeCompare(a.createdAt);
        case "MOST_USERS":
          return b.totalUsers - a.totalUsers;
        case "USAGE":
          return b.totalUsers / b.maxUsers - a.totalUsers / a.maxUsers;
      }
    });
    return sorted;
  }, [orgs, search, planFilter, statusFilter, sort]);

  const allSubdomains = useMemo(() => orgs.map((o) => o.subdomain), [orgs]);

  const openAdd = () => {
    setEditing(null);
    setDrawerOpen(true);
  };
  const openEdit = (org: SystemOrganization) => {
    setEditing(org);
    setDrawerOpen(true);
  };

  const handleSave = async (
    org: SystemOrganization,
    isNew: boolean,
    invitedEmail?: string,
  ): Promise<boolean> => {
    const prev = orgs.find((o) => o.id === org.id);
    const maxUsersChanged = !isNew && prev && prev.maxUsers !== org.maxUsers;
    try {
      await saveOrg.mutateAsync({ org, isNew });
    } catch (err) {
      toast.error(apiErrorMessage(err, t));
      return false;
    }
    if (maxUsersChanged) {
      toast.success(
        t("system.organizations.toastUserLimit", { value: org.maxUsers, name: org.name }),
      );
    } else {
      toast.success(t("system.organizations.toastSavedOk"));
    }
    if (isNew && invitedEmail) {
      setTimeout(
        () => toast.success(t("system.organizations.toastInviteSent", { email: invitedEmail })),
        400,
      );
    }
    return true;
  };

  const handleSuspend = async (org: SystemOrganization) => {
    try {
      await updateOrg.mutateAsync({ id: org.id, data: { status: "SUSPENDED" } });
    } catch (err) {
      toast.error(apiErrorMessage(err, t));
      return;
    }
    toast.success(t("system.organizations.toastSuspended", { name: org.name }));
  };

  const handleResetSU = (org: SystemOrganization) => {
    if (!org.superUser) {
      toast.error(t("system.organizations.toastNoSuperUser"));
      return;
    }
    toast.success(t("system.organizations.toastResetSent", { email: org.superUser.email }));
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleteConfirm !== deleteTarget.name) return;
    try {
      await deleteOrg.mutateAsync(deleteTarget.id);
    } catch (err) {
      toast.error(apiErrorMessage(err, t));
      return;
    }
    toast.success(t("system.organizations.toastDeleted", { name: deleteTarget.name }));
    setDeleteTarget(null);
    setDeleteConfirm("");
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100">
            {t("system.organizations.listTitle")}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {t("system.organizations.registeredOnPlatform", { count: orgs.length })}
          </p>
        </div>
        <Button onClick={openAdd} className="bg-indigo-600 text-white hover:bg-indigo-700">
          <Plus className="h-4 w-4" />
          {t("system.organizations.addOrganization")}
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-900/40 p-3 lg:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("system.organizations.searchPlaceholder")}
            className="pl-8 bg-slate-900 border-slate-700 text-slate-100"
          />
        </div>
        <Select value={planFilter} onValueChange={(v) => setPlanFilter(v as PlanFilter)}>
          <SelectTrigger className="lg:w-40 bg-slate-900 border-slate-700 text-slate-100">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t("system.organizations.allPlans")}</SelectItem>
            <SelectItem value="Basic">Basic</SelectItem>
            <SelectItem value="Pro">Pro</SelectItem>
            <SelectItem value="Enterprise">Enterprise</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
          <SelectTrigger className="lg:w-40 bg-slate-900 border-slate-700 text-slate-100">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t("system.organizations.allStatuses")}</SelectItem>
            <SelectItem value="ACTIVE">{t("system.organizations.statusActive")}</SelectItem>
            <SelectItem value="SUSPENDED">{t("system.organizations.statusSuspended")}</SelectItem>
            <SelectItem value="PENDING">{t("system.organizations.statusPending")}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
          <SelectTrigger className="lg:w-48 bg-slate-900 border-slate-700 text-slate-100">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="NAME_ASC">{t("system.organizations.sortNameAsc")}</SelectItem>
            <SelectItem value="NAME_DESC">{t("system.organizations.sortNameDesc")}</SelectItem>
            <SelectItem value="NEWEST">{t("system.organizations.sortNewest")}</SelectItem>
            <SelectItem value="MOST_USERS">{t("system.organizations.sortMostUsers")}</SelectItem>
            <SelectItem value="USAGE">{t("system.organizations.sortUsage")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/40 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-slate-800 hover:bg-transparent">
              <TableHead className="text-slate-400">
                {t("system.organizations.colOrganization")}
              </TableHead>
              <TableHead className="text-slate-400">{t("system.organizations.colPlan")}</TableHead>
              <TableHead className="text-slate-400">
                {t("system.organizations.colSuperUser")}
              </TableHead>
              <TableHead className="text-slate-400 text-right">
                {t("system.organizations.colOwners")}
              </TableHead>
              <TableHead className="text-slate-400 text-right">
                {t("system.organizations.colUsers")}
              </TableHead>
              <TableHead className="text-slate-400 text-right">
                {t("system.organizations.colMax")}
              </TableHead>
              <TableHead className="text-slate-400 w-44">
                {t("system.organizations.colUsage")}
              </TableHead>
              <TableHead className="text-slate-400">{t("common.status")}</TableHead>
              <TableHead className="text-slate-400">
                {t("system.organizations.colCreated")}
              </TableHead>
              <TableHead className="text-slate-400 text-right">{t("common.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className="text-center text-slate-500 py-10">
                  {t("system.organizations.emptyFilters")}
                </TableCell>
              </TableRow>
            )}
            {filtered.map((org) => {
              const pct = Math.round((org.totalUsers / org.maxUsers) * 100);
              const barColor =
                pct >= 95 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500";
              const rowHighlight = pct >= 95;
              return (
                <TableRow
                  key={org.id}
                  className={cn(
                    "border-slate-800",
                    rowHighlight ? "bg-red-500/5 hover:bg-red-500/10" : "hover:bg-slate-800/40",
                  )}
                >
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <LogoBrand branding={org.branding} size="sm" showName={false} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-100 truncate">
                          {org.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {org.subdomain}.app.ro
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <PlanBadge plan={org.plan} />
                  </TableCell>
                  <TableCell>
                    {org.superUser ? (
                      <div>
                        <div className="text-sm text-slate-100">
                          {org.superUser.firstName} {org.superUser.lastName}
                        </div>
                        <div className="text-xs text-slate-500">{org.superUser.email}</div>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 text-xs text-red-400">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {t("system.organizations.notAssigned")}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-right text-sm text-slate-200">
                    {org.totalOwners}
                  </TableCell>
                  <TableCell className="text-right text-sm text-slate-200">
                    {org.totalUsers}
                  </TableCell>
                  <TableCell className="text-right text-sm text-slate-400">
                    {org.maxUsers}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={cn("h-full rounded-full transition-all", barColor)}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                      <span className="text-xs text-slate-400 w-8 text-right">{pct}%</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={org.status} />
                  </TableCell>
                  <TableCell className="text-xs text-slate-400">{org.createdAt}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-slate-300 hover:bg-slate-800 hover:text-slate-100"
                        onClick={() => openEdit(org)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-slate-300 hover:bg-slate-800 hover:text-slate-100"
                        onClick={() => navigate({ to: "/system/organizations" })}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-slate-300 hover:bg-slate-800 hover:text-slate-100"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          <DropdownMenuItem onClick={() => handleSuspend(org)}>
                            <ShieldOff className="h-4 w-4" /> {t("system.organizations.suspendOrg")}
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleResetSU(org)}>
                            <KeyRound className="h-4 w-4" />{" "}
                            {t("system.organizations.resetSuperUserPwd")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() =>
                              navigate({ to: "/system/audit", search: { organizationId: org.id } })
                            }
                          >
                            <ScrollText className="h-4 w-4" />{" "}
                            {t("system.organizations.viewAuditLog")}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-red-600 focus:text-red-600"
                            onClick={() => {
                              setDeleteTarget(org);
                              setDeleteConfirm("");
                            }}
                          >
                            <Trash2 className="h-4 w-4" /> {t("system.organizations.deleteOrg")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <OrganizationFormDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        organization={editing}
        allSubdomains={allSubdomains}
        onSave={handleSave}
      />

      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("system.organizations.deleteOrgTitle")}</DialogTitle>
            <DialogDescription>
              {t("system.organizations.deleteOrgDesc")}
              <span className="ml-1 font-semibold">{deleteTarget?.name}</span>
            </DialogDescription>
          </DialogHeader>
          <Input
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder={deleteTarget?.name}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={!deleteTarget || deleteConfirm !== deleteTarget.name}
              onClick={confirmDelete}
            >
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PlanBadge({ plan }: { plan: SystemOrganization["plan"] }) {
  const styles: Record<SystemOrganization["plan"], string> = {
    Basic: "bg-slate-500/15 text-slate-300 border-slate-500/30",
    Pro: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
    Enterprise: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  };
  return (
    <Badge variant="outline" className={cn("border", styles[plan])}>
      {plan}
    </Badge>
  );
}

function StatusBadge({ status }: { status: SystemOrganization["status"] }) {
  const { t } = useAppTranslation();
  const map: Record<SystemOrganization["status"], { key: string; cls: string }> = {
    ACTIVE: {
      key: "system.organizations.statusActive",
      cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    },
    SUSPENDED: {
      key: "system.organizations.statusSuspended",
      cls: "bg-red-500/15 text-red-300 border-red-500/30",
    },
    PENDING: {
      key: "system.organizations.statusPending",
      cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    },
  };
  const { key, cls } = map[status];
  return (
    <Badge variant="outline" className={cn("border", cls)}>
      {t(key)}
    </Badge>
  );
}

import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Building2, LogIn, Pencil, Plus, Search } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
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
import { OrganizationFormDrawer } from "@/components/system/organization-form-drawer";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/hooks/use-language";
import { formatDate } from "@/lib/format-date";
import { apiErrorMessage } from "@/lib/mutation-errors";
import { filterAdminOrganizations, type AdminOrganizationFilter } from "@/lib/admin-organizations";
import {
  useOrganizations,
  useSaveOrganization,
  useUpdateOrganization,
} from "@/hooks/queries/use-organizations";
import type {
  BillingStatus,
  SystemOrganization,
  SystemOrgPlan,
  SystemOrgStatus,
} from "@/types/organization.types";

export const Route = createFileRoute("/admin/organizations")({
  component: OrganizationsPage,
});

const PLANS: SystemOrgPlan[] = ["Basic", "Pro", "Enterprise"];
const STATUSES: SystemOrgStatus[] = ["ACTIVE", "SUSPENDED", "PENDING"];

const PLAN_BADGE: Record<SystemOrgPlan, string> = {
  Basic: "bg-slate-100 dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:bg-slate-100",
  Pro: "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100",
  Enterprise:
    "bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 hover:bg-purple-100",
};

const STATUS_BADGE: Record<SystemOrgStatus, string> = {
  ACTIVE: "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 hover:bg-green-100",
  SUSPENDED: "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 hover:bg-red-100",
  PENDING:
    "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100",
};

const BILLING_BADGE: Record<BillingStatus, string> = {
  UP_TO_DATE:
    "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 hover:bg-green-100",
  OVERDUE:
    "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100",
  SUSPENDED: "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 hover:bg-red-100",
};

function OrganizationsPage() {
  const { t } = useTranslation();
  const { currentLanguage } = useLanguage();
  const { role, startImpersonation } = useAuth();
  const isSysAdmin = role === "SYSTEM_ADMINISTRATOR";
  const orgsQuery = useOrganizations({ enabled: isSysAdmin });
  const orgs = useMemo(() => orgsQuery.data ?? [], [orgsQuery.data]);
  const saveOrg = useSaveOrganization();
  const updateOrg = useUpdateOrganization();

  const [filter, setFilter] = useState<AdminOrganizationFilter>({
    search: "",
    status: "ALL",
    plan: "ALL",
  });

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<SystemOrganization | null>(null);
  const [impersonateTarget, setImpersonateTarget] = useState<SystemOrganization | null>(null);

  const filtered = useMemo(() => filterAdminOrganizations(orgs, filter), [orgs, filter]);
  const allSubdomains = useMemo(() => orgs.map((o) => o.subdomain), [orgs]);

  if (!isSysAdmin) {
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

  const openAdd = () => {
    setEditing(null);
    setDrawerOpen(true);
  };
  const openEdit = (o: SystemOrganization) => {
    setEditing(o);
    setDrawerOpen(true);
  };

  const handleSave = async (
    org: SystemOrganization,
    isNew: boolean,
    invitedEmail?: string,
  ): Promise<boolean> => {
    try {
      await saveOrg.mutateAsync({ org, isNew });
    } catch (err) {
      toast.error(apiErrorMessage(err, t));
      return false;
    }
    toast.success(t("adminOrgs.saved"));
    // Same behaviour as /system/organizations (the drawer's super-user step).
    if (isNew && invitedEmail) {
      toast.success(t("system.organizations.toastInviteSent", { email: invitedEmail }));
    }
    return true;
  };

  const toggleStatus = async (o: SystemOrganization) => {
    const next: SystemOrgStatus = o.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    try {
      await updateOrg.mutateAsync({ id: o.id, data: { status: next } });
      toast.success(next === "SUSPENDED" ? t("adminOrgs.suspended") : t("adminOrgs.activated"));
    } catch (err) {
      toast.error(apiErrorMessage(err, t));
    }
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
                  value={filter.search}
                  onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))}
                  placeholder={t("adminOrgs.searchPlaceholder")}
                  className="pl-8"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t("adminOrgs.status")}</Label>
              <Select
                value={filter.status}
                onValueChange={(v) =>
                  setFilter((f) => ({ ...f, status: v as AdminOrganizationFilter["status"] }))
                }
              >
                <SelectTrigger className="h-9 w-[170px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("adminOrgs.all")}</SelectItem>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`adminOrgs.statusLabel.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t("adminOrgs.plan")}</Label>
              <Select
                value={filter.plan}
                onValueChange={(v) =>
                  setFilter((f) => ({ ...f, plan: v as AdminOrganizationFilter["plan"] }))
                }
              >
                <SelectTrigger className="h-9 w-[170px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("adminOrgs.all")}</SelectItem>
                  {PLANS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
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
          {orgsQuery.isError ? (
            <QueryErrorState onRetry={() => void orgsQuery.refetch()} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("adminOrgs.table.organization")}</TableHead>
                  <TableHead>{t("adminOrgs.table.cui")}</TableHead>
                  <TableHead>{t("adminOrgs.table.plan")}</TableHead>
                  <TableHead>{t("adminOrgs.table.users")}</TableHead>
                  <TableHead>{t("adminOrgs.table.owners")}</TableHead>
                  <TableHead>{t("adminOrgs.table.status")}</TableHead>
                  <TableHead>{t("adminOrgs.table.billing")}</TableHead>
                  <TableHead>{t("adminOrgs.table.createdAt")}</TableHead>
                  <TableHead className="text-right">{t("adminOrgs.table.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orgsQuery.isLoading &&
                  Array.from({ length: 3 }).map((_, i) => (
                    <TableRow key={`skeleton-${i}`}>
                      <TableCell colSpan={9}>
                        <Skeleton className="h-8 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {!orgsQuery.isLoading && filtered.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="text-center text-sm text-muted-foreground py-8"
                    >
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
                          <div className="text-xs text-muted-foreground">{o.contactEmail}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm font-mono">{o.cui}</TableCell>
                    <TableCell>
                      <Badge className={PLAN_BADGE[o.plan]}>{o.plan}</Badge>
                    </TableCell>
                    <TableCell className="text-sm">{o.totalUsers}</TableCell>
                    <TableCell className="text-sm">{o.totalOwners}</TableCell>
                    <TableCell>
                      <Badge className={STATUS_BADGE[o.status]}>
                        {t(`adminOrgs.statusLabel.${o.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge className={BILLING_BADGE[o.billingStatus]}>
                        {t(`adminOrgs.billingLabel.${o.billingStatus}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                      {formatDate(o.createdAt, currentLanguage)}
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
                            disabled={updateOrg.isPending}
                            onClick={() => void toggleStatus(o)}
                          >
                            {t("adminOrgs.suspend")}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            className="bg-green-600 hover:bg-green-700 text-white"
                            disabled={updateOrg.isPending}
                            onClick={() => void toggleStatus(o)}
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
          )}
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

      <OrganizationFormDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        organization={editing}
        allSubdomains={allSubdomains}
        onSave={handleSave}
      />
    </div>
  );
}

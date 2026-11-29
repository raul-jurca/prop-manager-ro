import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { KeyRound, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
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
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/hooks/use-language";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { ROLE_ORDER, type Role } from "@/lib/roles";
import { useAuth } from "@/lib/auth-context";
import { formatDate } from "@/lib/format-date";
import { isConflict } from "@/lib/api-errors";
import { filterAdminUsers, userMutationErrorMessage, visibleAdminUsers } from "@/lib/user-list";
import {
  useDeactivateUser,
  useInviteUser,
  useRemoveUser,
  useUpdateUser,
  useUpdateUserRole,
  useUsers,
} from "@/hooks/queries/use-users";
import { useOrganizations } from "@/hooks/queries/use-organizations";
import { useResetPassword } from "@/hooks/queries/use-auth";
import type { User } from "@/types/user.types";
import type { SystemOrganization } from "@/types/organization.types";

export const Route = createFileRoute("/admin/users")({
  component: AdminUsersPage,
});

type UserStatus = NonNullable<User["status"]>;

const STATUS_BADGE: Record<UserStatus, string> = {
  ACTIVE: "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 hover:bg-green-100",
  INACTIVE: "bg-gray-200 dark:bg-gray-800/50 text-gray-700 dark:text-gray-300 hover:bg-gray-200",
  INVITED:
    "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100",
  REMOVED: "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 hover:bg-red-100",
};

const INVITE_ROLES: Role[] = ["OWNER", "AGENT", "PUBLISHING_MANAGER"];

/** What the edit dialog changes: name, role and the ACTIVE / INACTIVE status. */
interface EditDraft {
  user: User;
  name: string;
  role: Role;
  status: UserStatus;
}

function AdminUsersPage() {
  const { t } = useTranslation();
  const { role } = useAuth();
  const { currentLanguage } = useLanguage();
  const isSysadmin = role === "SYSTEM_ADMINISTRATOR";
  // Both lists are SYSTEM_ADMINISTRATOR-only on the API: no requests for anyone else.
  const usersQuery = useUsers(undefined, { enabled: isSysadmin });
  const orgsQuery = useOrganizations({ enabled: isSysadmin });
  const inviteUser = useInviteUser();
  const updateUser = useUpdateUser();
  const updateUserRole = useUpdateUserRole();
  const toggleUser = useDeactivateUser();
  const removeUser = useRemoveUser();
  const resetPasswordMutation = useResetPassword();

  const [search, setSearch] = useState("");
  const [orgFilter, setOrgFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<EditDraft | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);

  const organizations = orgsQuery.data ?? [];

  // Hooks must run unconditionally, before any early return below.
  const list = useMemo(() => visibleAdminUsers(usersQuery.data ?? []), [usersQuery.data]);
  const filtered = useMemo(
    () =>
      filterAdminUsers(list, {
        search,
        orgId: orgFilter,
        role: roleFilter,
        status: statusFilter,
      }),
    [list, search, orgFilter, roleFilter, statusFilter],
  );

  const statusLabel = (s: UserStatus) =>
    s === "ACTIVE"
      ? t("adminUsers.statusActive")
      : s === "INACTIVE"
        ? t("adminUsers.statusInactive")
        : s === "INVITED"
          ? t("adminUsers.statusInvited")
          : t("orgAdmin.users.statusRemoved");

  if (!isSysadmin) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          {t("adminUsers.restrictedAccess")}
          <div className="mt-4">
            <Button asChild variant="outline">
              <Link to="/">{t("common.backToDashboard")}</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const orgName = (id: string) => organizations.find((o) => o.id === id)?.name ?? "—";
  const toastError = (err: unknown) => toast.error(userMutationErrorMessage(err, t));

  const toggleStatus = async (u: User) => {
    try {
      await toggleUser.mutateAsync(u.id);
      toast.success(
        u.status === "INACTIVE" ? t("adminUsers.toastActivated") : t("adminUsers.toastDeactivated"),
      );
    } catch (err) {
      toastError(err);
    }
  };

  const resetPassword = async (u: User) => {
    try {
      await resetPasswordMutation.mutateAsync(u.email);
      toast.success(t("adminUsers.toastResetSent", { email: u.email }));
    } catch (err) {
      toastError(err);
    }
  };

  const deleteUser = async () => {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    try {
      await removeUser.mutateAsync(target.id);
      toast.success(t("adminUsers.toastDeleted", { name: target.name }));
    } catch (err) {
      toastError(err);
    }
  };

  const handleInvite = async (data: { email: string; role: Role; organization_id: string }) => {
    const email = data.email.trim();
    if (!email.includes("@")) return toast.error(t("adminUsers.errEmail"));
    if (!data.organization_id) return toast.error(t("adminUsers.errOrg"));
    try {
      await inviteUser.mutateAsync({
        name: email.split("@")[0],
        email,
        role: data.role,
        organization_id: data.organization_id,
      });
      toast.success(t("adminUsers.toastInvited", { email }));
      setInviteOpen(false);
    } catch (err) {
      toast.error(
        isConflict(err) ? t("orgAdmin.addUser.emailDuplicate") : userMutationErrorMessage(err, t),
      );
    }
  };

  const handleSaveEdit = async (draft: EditDraft) => {
    const name = draft.name.trim();
    if (!name) return toast.error(t("adminUsers.errName"));
    const { user } = draft;
    try {
      // The status toggle first: it is the step that can be refused (USER_LIMIT_REACHED on
      // reactivation), so a refusal leaves nothing half-saved.
      if (draft.status !== (user.status ?? "ACTIVE")) await toggleUser.mutateAsync(user.id);
      if (name !== user.name) await updateUser.mutateAsync({ id: user.id, data: { name } });
      if (draft.role !== user.role) {
        await updateUserRole.mutateAsync({ id: user.id, role: draft.role });
      }
      toast.success(t("adminUsers.toastSaved"));
      setEditing(null);
    } catch (err) {
      toastError(err);
    }
  };

  const saving = updateUser.isPending || updateUserRole.isPending || toggleUser.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("adminUsers.title")}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">{t("adminUsers.subtitle")}</p>
        </div>
        <Button onClick={() => setInviteOpen(true)}>
          <Plus className="h-4 w-4" />
          {t("adminUsers.invite")}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("adminUsers.filtersTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1 flex-1 min-w-[220px]">
              <Label className="text-xs text-muted-foreground">{t("adminUsers.search")}</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("adminUsers.searchPlaceholder")}
                  className="pl-8"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t("adminUsers.colOrg")}</Label>
              <Select value={orgFilter} onValueChange={setOrgFilter}>
                <SelectTrigger className="h-9 w-[210px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("adminUsers.allOrgs")}</SelectItem>
                  {organizations.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t("adminUsers.colRole")}</Label>
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="h-9 w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("adminUsers.allRoles")}</SelectItem>
                  {ROLE_ORDER.map((r) => (
                    <SelectItem key={r} value={r}>
                      {t(`roles.${r}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t("adminUsers.colStatus")}</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-9 w-[150px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("adminUsers.allStatuses")}</SelectItem>
                  <SelectItem value="ACTIVE">{t("adminUsers.statusActive")}</SelectItem>
                  <SelectItem value="INACTIVE">{t("adminUsers.statusInactive")}</SelectItem>
                  <SelectItem value="INVITED">{t("adminUsers.statusInvited")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="ml-auto text-sm text-muted-foreground">
              {t("adminUsers.countOf", { shown: filtered.length, total: list.length })}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("adminUsers.allUsers")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminUsers.colUser")}</TableHead>
                <TableHead>{t("adminUsers.colRole")}</TableHead>
                <TableHead>{t("adminUsers.colOrg")}</TableHead>
                <TableHead>{t("adminUsers.colStatus")}</TableHead>
                <TableHead>{t("adminUsers.colLastLogin")}</TableHead>
                <TableHead>{t("adminUsers.colCreated")}</TableHead>
                <TableHead className="text-right">{t("adminUsers.colActions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {usersQuery.isLoading &&
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7}>
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              {usersQuery.isError && (
                <TableRow>
                  <TableCell colSpan={7}>
                    <QueryErrorState onRetry={() => void usersQuery.refetch()} />
                  </TableCell>
                </TableRow>
              )}
              {usersQuery.isSuccess && filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-sm text-muted-foreground py-8">
                    {t("adminUsers.noUsersMatch")}
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((u) => {
                const status = u.status ?? "ACTIVE";
                const lastLogin = u.lastLoginAt ?? u.last_active;
                return (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="text-xs">{u.avatar_initials}</AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="font-medium text-foreground">{u.name}</div>
                          <div className="text-xs text-muted-foreground">{u.email}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{t(`roles.${u.role}`)}</Badge>
                    </TableCell>
                    <TableCell className="text-sm">{orgName(u.organization_id)}</TableCell>
                    <TableCell>
                      <Badge className={STATUS_BADGE[status]}>{statusLabel(status)}</Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {lastLogin ? formatDate(lastLogin, currentLanguage) : "—"}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                      {u.createdAt ? formatDate(u.createdAt, currentLanguage) : "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setEditing({ user: u, name: u.name, role: u.role, status })
                          }
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {t("adminUsers.edit")}
                        </Button>
                        {status === "ACTIVE" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50 hover:text-red-800"
                            disabled={toggleUser.isPending}
                            onClick={() => void toggleStatus(u)}
                          >
                            {t("adminUsers.deactivate")}
                          </Button>
                        ) : status === "INACTIVE" ? (
                          <Button
                            size="sm"
                            className="bg-green-600 hover:bg-green-700 text-white"
                            disabled={toggleUser.isPending}
                            onClick={() => void toggleStatus(u)}
                          >
                            {t("adminUsers.activate")}
                          </Button>
                        ) : null}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" className="h-8 w-8">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => void resetPassword(u)}>
                              <KeyRound className="h-4 w-4" />
                              {t("adminUsers.resetPassword")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-red-600 dark:text-red-300 focus:text-red-700"
                              onClick={() => setDeleting(u)}
                            >
                              <Trash2 className="h-4 w-4" />
                              {t("adminUsers.deleteUser")}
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
        </CardContent>
      </Card>

      <InviteDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        organizations={organizations}
        submitting={inviteUser.isPending}
        onInvite={(data) => void handleInvite(data)}
      />

      {editing && (
        <EditDialog
          open={!!editing}
          onOpenChange={(v) => !v && setEditing(null)}
          value={editing}
          orgName={orgName(editing.user.organization_id)}
          saving={saving}
          onChange={setEditing}
          onSave={(draft) => void handleSaveEdit(draft)}
        />
      )}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminUsers.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("adminUsers.deleteDescription", {
                name: deleting?.name ?? "",
                email: deleting?.email ?? "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => void deleteUser()}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

interface InviteDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  organizations: SystemOrganization[];
  submitting: boolean;
  onInvite: (data: { email: string; role: Role; organization_id: string }) => void;
}

function InviteDialog({
  open,
  onOpenChange,
  organizations,
  submitting,
  onInvite,
}: InviteDialogProps) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("AGENT");
  const [orgId, setOrgId] = useState("");
  // Until the admin picks one, the first organization is preselected (the list loads async).
  const selectedOrgId = orgId || organizations[0]?.id || "";

  const reset = () => {
    setEmail("");
    setRole("AGENT");
    setOrgId("");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) reset();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("adminUsers.invite")}</DialogTitle>
          <DialogDescription>{t("adminUsers.inviteDescription")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label>{t("common.email")}</Label>
            <Input
              type="email"
              placeholder={t("adminUsers.emailPlaceholder")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>{t("adminUsers.colRole")}</Label>
              <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INVITE_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {t(`roles.${r}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{t("adminUsers.colOrg")}</Label>
              <Select value={selectedOrgId} onValueChange={setOrgId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {organizations.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={submitting}
            onClick={() => onInvite({ email, role, organization_id: selectedOrgId })}
          >
            {t("adminUsers.inviteSend")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface EditDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  value: EditDraft;
  /** Read-only: moving users between organizations is not supported. */
  orgName: string;
  saving: boolean;
  onChange: (draft: EditDraft) => void;
  onSave: (draft: EditDraft) => void;
}

function EditDialog({
  open,
  onOpenChange,
  value,
  orgName,
  saving,
  onChange,
  onSave,
}: EditDialogProps) {
  const { t } = useTranslation();
  const set = <K extends keyof EditDraft>(k: K, v: EditDraft[K]) => onChange({ ...value, [k]: v });
  // Only ACTIVE ↔ INACTIVE can be toggled; an invitation stays pending until accepted.
  const canToggle = value.user.status !== "INVITED";

  const statusText =
    value.status === "ACTIVE"
      ? t("adminUsers.statusActive")
      : value.status === "INVITED"
        ? t("adminUsers.statusInvited")
        : t("adminUsers.statusInactive");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("adminUsers.editTitle")}</DialogTitle>
          <DialogDescription>{t("adminUsers.editDescription")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label>{t("adminUsers.name")}</Label>
            <Input value={value.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>{t("common.email")}</Label>
            <Input value={value.user.email} readOnly className="bg-muted/50" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>{t("adminUsers.colRole")}</Label>
              <Select value={value.role} onValueChange={(v) => set("role", v as Role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_ORDER.map((r) => (
                    <SelectItem key={r} value={r}>
                      {t(`roles.${r}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{t("adminUsers.colOrg")}</Label>
              <Input value={orgName} readOnly className="bg-muted/50" />
              <p className="text-xs text-muted-foreground">{t("adminUsers.orgReadOnlyHint")}</p>
            </div>
          </div>
          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <Label className="text-sm">{t("adminUsers.accountStatus")}</Label>
              <p className="text-xs text-muted-foreground">
                {canToggle ? t("adminUsers.accountStatusHint") : t("adminUsers.statusInvitedHint")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">{statusText}</span>
              <Switch
                checked={value.status === "ACTIVE"}
                disabled={!canToggle}
                onCheckedChange={(c) => set("status", c ? "ACTIVE" : "INACTIVE")}
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button disabled={saving} onClick={() => onSave(value)}>
            {t("adminUsers.saveChanges")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

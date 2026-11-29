import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Mail, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/lib/auth-context";
import { ROLES, type Role } from "@/lib/roles";
import {
  useUsers,
  useDeactivateUser,
  useRemoveUser,
  useRestoreUser,
  useResendInvite,
} from "@/hooks/queries/use-users";
import { useOrganizationLimits } from "@/hooks/use-organization-limits";
import { sortUsersInvitedFirst, userMutationErrorMessage } from "@/lib/user-list";
import type { User } from "@/types/user.types";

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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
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
import { Skeleton } from "@/components/ui/skeleton";
import { UserLimitBar } from "@/components/shared/user-limit-bar";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { AddUserModal } from "@/components/org/add-user-modal";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/org/users")({
  component: OrgUsersPage,
});

function OrgUsersPage() {
  const { t } = useTranslation();
  const { organization } = useAuth();
  const orgId = organization!.id;
  const usersQuery = useUsers(orgId);
  const toggleActive = useDeactivateUser();
  const removeUser = useRemoveUser();
  const restoreUser = useRestoreUser();
  const resendInvite = useResendInvite();
  const limits = useOrganizationLimits();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<{ id: string; email: string } | null>(null);

  const sortedUsers = useMemo(
    () => sortUsersInvitedFirst(usersQuery.data ?? []),
    [usersQuery.data],
  );

  if (usersQuery.isLoading) return <OrgUsersSkeleton />;
  if (usersQuery.isError) return <QueryErrorState onRetry={() => void usersQuery.refetch()} />;

  const busy =
    toggleActive.isPending ||
    removeUser.isPending ||
    restoreUser.isPending ||
    resendInvite.isPending;

  const toastError = (err: unknown) => toast.error(userMutationErrorMessage(err, t));

  const toggleStatus = async (userId: string, currentStatus: string) => {
    try {
      await toggleActive.mutateAsync(userId);
      toast.success(
        currentStatus === "ACTIVE"
          ? t("orgAdmin.users.toastDeactivated")
          : t("orgAdmin.users.toastActivated"),
      );
    } catch (err) {
      toastError(err);
    }
  };

  const highlight = (id: string) => {
    setHighlightedId(id);
    setTimeout(() => setHighlightedId(null), 3000);
  };

  const handleResend = async (u: { id: string; email: string }) => {
    try {
      await resendInvite.mutateAsync(u.id);
      toast.success(t("orgAdmin.addUser.invitationResent", { email: u.email }));
    } catch (err) {
      toastError(err);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    const target = revokeTarget;
    setRevokeTarget(null);
    try {
      await removeUser.mutateAsync(target.id);
      toast.success(t("orgAdmin.addUser.invitationRevoked"));
    } catch (err) {
      toastError(err);
    }
  };

  const handleRemoveUser = async (u: { id: string; name: string }) => {
    try {
      await removeUser.mutateAsync(u.id);
      toast.success(t("orgAdmin.users.toastRemoved", { name: u.name }));
    } catch (err) {
      toastError(err);
    }
  };

  const handleUndoRemove = async (u: { id: string; name: string }) => {
    try {
      await restoreUser.mutateAsync(u.id);
      toast.success(t("orgAdmin.users.toastUndo", { name: u.name }));
    } catch (err) {
      toastError(err);
    }
  };

  const canAdd = !limits.isLoading && limits.canAddUser;

  const addButton = (
    <Button
      onClick={() => setModalOpen(true)}
      disabled={!canAdd}
      className={cn(
        "gap-2 relative",
        canAdd
          ? "bg-indigo-600 text-white hover:bg-indigo-700"
          : "bg-gray-300 text-gray-600 cursor-not-allowed hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-500",
      )}
    >
      <Plus className="h-4 w-4" />
      {t("orgAdmin.users.addButton")}
      {limits.limitStatus === "near" && canAdd && (
        <span
          aria-hidden
          className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-background"
        />
      )}
    </Button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("orgAdmin.users.title")}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {t("orgAdmin.users.subtitleCount", {
              count: limits.currentUserCount,
              org: organization?.name ?? "",
            })}
          </p>
        </div>
        {limits.organizationId && limits.isAtLimit ? (
          <TooltipProvider delayDuration={150}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0}>{addButton}</span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-xs text-xs">
                {t("orgAdmin.users.addUserDisabledTooltip", { max: limits.maxUsers })}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          addButton
        )}
      </div>

      {limits.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <UserLimitBar
          maxUsers={limits.maxUsers}
          currentUserCount={limits.currentUserCount}
          showWarning
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t("orgAdmin.users.tableTitle", { count: sortedUsers.length })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("orgAdmin.users.colUser")}</TableHead>
                <TableHead>{t("orgAdmin.users.colRole")}</TableHead>
                <TableHead>{t("orgAdmin.users.colStatus")}</TableHead>
                <TableHead>{t("orgAdmin.users.colLastActive")}</TableHead>
                <TableHead className="text-right">{t("orgAdmin.users.colActions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedUsers.map((u) => {
                const status = u.status ?? "ACTIVE";
                const isInvited = status === "INVITED";
                const isHighlighted = highlightedId === u.id;
                return (
                  <TableRow key={u.id} className={cn(isHighlighted && "row-highlight")}>
                    <TableCell>
                      <div className="font-medium text-foreground">{u.name}</div>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-medium">
                        {ROLES[u.role as Role]?.label ?? u.role}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {isInvited ? (
                        <Badge className="gap-1 bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200">
                          <Mail className="h-3 w-3" />
                          {t("orgAdmin.addUser.invitedStatus")}
                        </Badge>
                      ) : status === "REMOVED" ? (
                        <Badge className="bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300">
                          {t("orgAdmin.users.statusRemoved")}
                        </Badge>
                      ) : status === "INACTIVE" ? (
                        <Badge className="bg-gray-200 dark:bg-gray-800/50 text-gray-700 dark:text-gray-300">
                          {t("orgAdmin.users.statusInactive")}
                        </Badge>
                      ) : (
                        <Badge className="bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300">
                          {t("orgAdmin.users.statusActive")}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {isInvited ? (
                        <span className="italic">{t("orgAdmin.addUser.pendingInvitation")}</span>
                      ) : (
                        (u.last_active ?? "—")
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        {isInvited ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => handleResend({ id: u.id, email: u.email })}
                            >
                              {t("orgAdmin.addUser.resendInvitation")}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-red-300 text-red-700 hover:bg-red-50"
                              disabled={busy}
                              onClick={() => setRevokeTarget({ id: u.id, email: u.email })}
                            >
                              {t("orgAdmin.addUser.revokeInvitation")}
                            </Button>
                          </>
                        ) : status === "REMOVED" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1.5 border-indigo-300 text-indigo-700 hover:bg-indigo-50"
                            disabled={busy}
                            onClick={() => handleUndoRemove({ id: u.id, name: u.name })}
                          >
                            <Undo2 className="h-3.5 w-3.5" />
                            {t("orgAdmin.users.undo")}
                          </Button>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1.5"
                              onClick={() => setEditingUser(u)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              {t("orgAdmin.users.edit")}
                            </Button>
                            {status === "ACTIVE" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-red-300 text-red-700 hover:bg-red-50"
                                disabled={busy}
                                onClick={() => toggleStatus(u.id, status)}
                              >
                                {t("orgAdmin.users.deactivate")}
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                className="bg-green-600 hover:bg-green-700 text-white"
                                disabled={busy}
                                onClick={() => toggleStatus(u.id, status)}
                              >
                                {t("orgAdmin.users.activate")}
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1.5 border-red-300 text-red-700 hover:bg-red-50"
                              disabled={busy}
                              onClick={() => handleRemoveUser({ id: u.id, name: u.name })}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              {t("orgAdmin.users.remove")}
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {sortedUsers.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-8">
                    {t("orgAdmin.users.empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <AddUserModal open={modalOpen} onOpenChange={setModalOpen} onUserAdded={highlight} />

      <AddUserModal
        open={!!editingUser}
        onOpenChange={(o) => !o && setEditingUser(null)}
        user={editingUser}
        onUserUpdated={(id) => {
          setEditingUser(null);
          highlight(id);
        }}
      />

      <AlertDialog open={!!revokeTarget} onOpenChange={(o) => !o && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("orgAdmin.addUser.revokeInvitation")}</AlertDialogTitle>
            <AlertDialogDescription>
              {revokeTarget && t("orgAdmin.addUser.revokeConfirm", { email: revokeTarget.email })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleRevoke()}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {t("orgAdmin.addUser.revokeInvitation")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function OrgUsersSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-4 w-80" />
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-64" />
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <Skeleton className="h-4 w-24" />
                </TableHead>
                <TableHead>
                  <Skeleton className="h-4 w-16" />
                </TableHead>
                <TableHead>
                  <Skeleton className="h-4 w-16" />
                </TableHead>
                <TableHead>
                  <Skeleton className="h-4 w-32" />
                </TableHead>
                <TableHead className="text-right">
                  <Skeleton className="h-4 w-16 ml-auto" />
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <Skeleton className="h-4 w-32 mb-1.5" />
                    <Skeleton className="h-3 w-48" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-8 w-[200px]" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-6 w-16 rounded-full" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-24" />
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end">
                      <Skeleton className="h-8 w-28" />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

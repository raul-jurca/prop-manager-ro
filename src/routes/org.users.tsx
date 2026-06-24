import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Plus } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { ROLES, ROLE_ORDER, type Role } from "@/lib/roles";
import {
  useUsers,
  useUpdateUserRole,
  useDeactivateUser,
} from "@/hooks/queries/use-users";
import { useOrganizationLimits } from "@/hooks/use-organization-limits";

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { UserLimitBar } from "@/components/shared/user-limit-bar";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/org/users")({
  component: OrgUsersPage,
});

const ASSIGNABLE_ROLES: Role[] = ROLE_ORDER.filter(
  (r) => r !== "SYSTEM_ADMINISTRATOR",
);

function OrgUsersPage() {
  const { organization } = useAuth();
  const orgId = organization!.id;
  const { data: orgUsers = [], isLoading } = useUsers(orgId);
  const updateRole = useUpdateUserRole();
  const toggleActive = useDeactivateUser();
  const limits = useOrganizationLimits();

  if (isLoading) return <OrgUsersSkeleton />;




  const setRole = async (userId: string, role: Role) => {
    await updateRole.mutateAsync({ id: userId, role });
    toast.success(`Rol actualizat: ${ROLES[role].label}`);
  };

  const toggleStatus = async (userId: string, currentStatus?: string) => {
    await toggleActive.mutateAsync(userId);
    toast.success(
      currentStatus === "ACTIVE" ? "Utilizator dezactivat" : "Utilizator activat",
    );
  };

  const handleAddUser = () => {
    if (!limits.canAddUser) return;
    toast.info("Add User flow is mocked in this demo.");
  };

  const addButton = (
    <Button
      onClick={handleAddUser}
      disabled={!limits.canAddUser}
      className={cn(
        "relative",
        limits.canAddUser
          ? "bg-indigo-600 text-white hover:bg-indigo-700"
          : "bg-gray-300 text-gray-600 cursor-not-allowed hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-500",
      )}
    >
      <Plus className="h-4 w-4" />
      Add User
      {limits.limitStatus === "near" && (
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
          <h1 className="text-2xl font-semibold tracking-tight">Utilizatori</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {limits.currentUserCount} users in {organization?.name}
          </p>
        </div>
        {limits.isAtLimit ? (
          <TooltipProvider delayDuration={150}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0}>{addButton}</span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-xs text-xs">
                User limit reached ({limits.maxUsers}/{limits.maxUsers}).
                Contact your System Administrator to increase the limit.
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          addButton
        )}
      </div>

      <UserLimitBar
        maxUsers={limits.maxUsers}
        currentUserCount={limits.currentUserCount}
        showWarning
      />



      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Utilizatori în organizație ({orgUsers.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Utilizator</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Ultima activitate</TableHead>
                <TableHead className="text-right">Acțiuni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orgUsers.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">{u.name}</div>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                  </TableCell>
                  <TableCell>
                    <Select
                      value={u.role}
                      onValueChange={(v) => setRole(u.id, v as Role)}
                    >
                      <SelectTrigger className="h-8 w-[200px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ASSIGNABLE_ROLES.map((r) => (
                          <SelectItem key={r} value={r}>
                            {ROLES[r].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    {u.status === "INACTIVE" ? (
                      <Badge className="bg-gray-200 dark:bg-gray-800/50 text-gray-700 dark:text-gray-300">
                        Inactiv
                      </Badge>
                    ) : (
                      <Badge className="bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300">
                        Activ
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {u.last_active ?? "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end">
                      {u.status === "ACTIVE" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-red-300 text-red-700 hover:bg-red-50"
                          onClick={() => toggleStatus(u.id, u.status)}
                        >
                          Dezactivează
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          className="bg-green-600 hover:bg-green-700 text-white"
                          onClick={() => toggleStatus(u.id, u.status)}
                        >
                          Activează
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {orgUsers.length === 0 && !isLoading && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-8">
                    Niciun utilizator în organizație încă.
                  </TableCell>
                </TableRow>
              )}
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-8">
                    Se încarcă…
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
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
                <TableHead><Skeleton className="h-4 w-24" /></TableHead>
                <TableHead><Skeleton className="h-4 w-16" /></TableHead>
                <TableHead><Skeleton className="h-4 w-16" /></TableHead>
                <TableHead><Skeleton className="h-4 w-32" /></TableHead>
                <TableHead className="text-right"><Skeleton className="h-4 w-16 ml-auto" /></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <Skeleton className="h-4 w-32 mb-1.5" />
                    <Skeleton className="h-3 w-48" />
                  </TableCell>
                  <TableCell><Skeleton className="h-8 w-[200px]" /></TableCell>
                  <TableCell><Skeleton className="h-6 w-16 rounded-full" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-24" /></TableCell>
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


import { toast } from "sonner";
import { useAppTranslation } from "@/hooks/use-app-translation";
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
  useUsers,
  useUpdateUserRole,
  useDeactivateUser,
} from "@/hooks/queries/use-users";
import { useOrganizations } from "@/hooks/queries/use-organizations";
import { ROLE_ORDER, type Role } from "@/lib/roles";

export function UsersTable() {
  const { t } = useAppTranslation();
  const { data: users = [] } = useUsers();
  const { data: orgs = [] } = useOrganizations();
  const updateRole = useUpdateUserRole();
  const toggleActive = useDeactivateUser();

  const handleRoleChange = async (userId: string, role: Role) => {
    await updateRole.mutateAsync({ id: userId, role });
    toast.success(t("adminUsers.toastRole", { role: t(`roles.${role}`) }));
  };

  const toggleStatus = async (userId: string, currentStatus?: string) => {
    await toggleActive.mutateAsync(userId);
    toast.success(
      currentStatus === "ACTIVE"
        ? t("adminUsers.toastDeactivated")
        : t("adminUsers.toastActivated"),
    );
  };

  const orgName = (id: string) =>
    orgs.find((o) => o.id === id)?.name ?? "—";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("adminUsers.title")}
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          {t("adminUsers.subtitle")}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t("adminUsers.tableTitle", { count: users.length })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("adminUsers.colUser")}</TableHead>
                <TableHead>{t("adminUsers.colRole")}</TableHead>
                <TableHead>{t("adminUsers.colOrg")}</TableHead>
                <TableHead>{t("adminUsers.colStatus")}</TableHead>
                <TableHead>{t("adminUsers.colLastActivity")}</TableHead>
                <TableHead className="text-right">{t("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">{u.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {u.email}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Select
                      value={u.role}
                      onValueChange={(v) => handleRoleChange(u.id, v as Role)}
                    >
                      <SelectTrigger className="h-8 w-[180px]">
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
                  </TableCell>
                  <TableCell className="text-sm">
                    {orgName(u.organization_id)}
                  </TableCell>
                  <TableCell>
                    {u.status === "INACTIVE" ? (
                      <Badge className="bg-gray-200 dark:bg-gray-800/50 text-gray-700 dark:text-gray-300 hover:bg-gray-200">
                        {t("adminUsers.statusInactive")}
                      </Badge>
                    ) : (
                      <Badge className="bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 hover:bg-green-100">
                        {t("adminUsers.statusActive")}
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
                          className="border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50 hover:text-red-800"
                          onClick={() => toggleStatus(u.id, u.status)}
                        >
                          {t("adminUsers.deactivate")}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          className="bg-green-600 hover:bg-green-700 text-white"
                          onClick={() => toggleStatus(u.id, u.status)}
                        >
                          {t("adminUsers.activate")}
                        </Button>
                      )}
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

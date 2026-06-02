import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

import { useAuth } from "@/lib/auth-context";
import { users } from "@/data/mockData";
import { ROLES, ROLE_ORDER, type Role } from "@/lib/roles";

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

export const Route = createFileRoute("/org/users")({
  component: OrgUsersPage,
});

// Roles assignable inside an organization (no SYSTEM_ADMINISTRATOR).
const ASSIGNABLE_ROLES: Role[] = ROLE_ORDER.filter(
  (r) => r !== "SYSTEM_ADMINISTRATOR",
);

function OrgUsersPage() {
  const { organization } = useAuth();
  const orgId = organization!.id;
  const [, bump] = useState(0);
  const rerender = () => bump((n) => n + 1);

  const orgUsers = users.filter((u) => u.organization_id === orgId);

  const setRole = (userId: string, role: Role) => {
    const u = users.find((x) => x.id === userId);
    if (!u) return;
    u.role = role;
    rerender();
    toast.success(`Rol actualizat: ${ROLES[role].label}`);
  };

  const toggleStatus = (userId: string) => {
    const u = users.find((x) => x.id === userId);
    if (!u) return;
    u.status = u.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    rerender();
    toast.success(
      u.status === "ACTIVE" ? "Utilizator activat" : "Utilizator dezactivat",
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Utilizatori</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Administrează conturile și permisiunile din organizația ta.
        </p>
      </div>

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
                          onClick={() => toggleStatus(u.id)}
                        >
                          Dezactivează
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          className="bg-green-600 hover:bg-green-700 text-white"
                          onClick={() => toggleStatus(u.id)}
                        >
                          Activează
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {orgUsers.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-8">
                    Niciun utilizator în organizație încă.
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

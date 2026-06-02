import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  KeyRound,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  AlertTriangle,
} from "lucide-react";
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
import { ROLES, ROLE_ORDER, type Role } from "@/lib/roles";
import { useAuth } from "@/lib/auth-context";
import { users as seedUsers, organizations } from "@/data/mockData";

export const Route = createFileRoute("/admin/users")({
  component: AdminUsersPage,
});

type UserStatus = "ACTIVE" | "INACTIVE" | "INVITED";

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  organization_id: string;
  avatar_initials: string;
  status: UserStatus;
  last_active?: string;
  created_at: string;
}

const STATUS_LABEL: Record<UserStatus, string> = {
  ACTIVE: "Activ",
  INACTIVE: "Inactiv",
  INVITED: "Invitat",
};
const STATUS_BADGE: Record<UserStatus, string> = {
  ACTIVE: "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 hover:bg-green-100",
  INACTIVE: "bg-gray-200 dark:bg-gray-800/50 text-gray-700 dark:text-gray-300 hover:bg-gray-200",
  INVITED: "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100",
};

const INVITE_ROLES: Role[] = ["OWNER", "AGENT", "PUBLISHING_MANAGER"];

const seedToAdmin = (): AdminUser[] =>
  seedUsers.map((u, i) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    organization_id: u.organization_id,
    avatar_initials: u.avatar_initials,
    status: (u.status === "INACTIVE" ? "INACTIVE" : "ACTIVE") as UserStatus,
    last_active: u.last_active,
    created_at: new Date(Date.now() - (i + 1) * 1000 * 60 * 60 * 24 * 30)
      .toISOString()
      .slice(0, 10),
  }));

function initialsOf(input: string) {
  const parts = input.trim().split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

function AdminUsersPage() {
  const { role } = useAuth();
  const [list, setList] = useState<AdminUser[]>(seedToAdmin);
  const [search, setSearch] = useState("");
  const [orgFilter, setOrgFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState<AdminUser | null>(null);

  if (role !== "SYSTEM_ADMINISTRATOR") {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          Acces restricționat. Doar Administratorul de Sistem poate vedea această pagină.
          <div className="mt-4">
            <Button asChild variant="outline">
              <Link to="/">Înapoi la dashboard</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const orgName = (id: string) =>
    organizations.find((o) => o.id === id)?.name ?? "—";

  const filtered = useMemo(() => {
    return list.filter((u) => {
      if (orgFilter !== "ALL" && u.organization_id !== orgFilter) return false;
      if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
      if (statusFilter !== "ALL" && u.status !== statusFilter) return false;
      if (search) {
        const s = search.toLowerCase();
        if (
          !u.name.toLowerCase().includes(s) &&
          !u.email.toLowerCase().includes(s)
        )
          return false;
      }
      return true;
    });
  }, [list, search, orgFilter, roleFilter, statusFilter]);

  const toggleStatus = (u: AdminUser) => {
    setList((prev) =>
      prev.map((x) =>
        x.id === u.id
          ? { ...x, status: x.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }
          : x,
      ),
    );
    toast.success(
      u.status === "ACTIVE" ? "Utilizator dezactivat." : "Utilizator activat.",
    );
  };

  const resetPassword = (u: AdminUser) => {
    toast.success(`Email de resetare trimis la ${u.email}`);
  };

  const deleteUser = () => {
    if (!deleting) return;
    setList((prev) => prev.filter((x) => x.id !== deleting.id));
    toast.success(`Utilizator șters: ${deleting.name}`);
    setDeleting(null);
  };

  const handleInvite = (data: {
    email: string;
    role: Role;
    organization_id: string;
    message: string;
  }) => {
    if (!data.email.includes("@")) return toast.error("Email invalid.");
    if (!data.organization_id) return toast.error("Selectează o organizație.");
    const newUser: AdminUser = {
      id: `user-${Date.now()}`,
      name: data.email.split("@")[0],
      email: data.email,
      role: data.role,
      organization_id: data.organization_id,
      avatar_initials: initialsOf(data.email),
      status: "INVITED",
      created_at: new Date().toISOString().slice(0, 10),
    };
    setList((prev) => [newUser, ...prev]);
    toast.success(`Invitație trimisă la ${data.email}`);
    setInviteOpen(false);
  };

  const handleSaveEdit = (u: AdminUser) => {
    if (!u.name.trim()) return toast.error("Numele este obligatoriu.");
    setList((prev) => prev.map((x) => (x.id === u.id ? u : x)));
    toast.success("Modificările au fost salvate.");
    setEditing(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Utilizatori
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Administrează conturile, rolurile și invitațiile pe toate organizațiile.
          </p>
        </div>
        <Button onClick={() => setInviteOpen(true)}>
          <Plus className="h-4 w-4" />
          Invită utilizator
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Filtre</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1 flex-1 min-w-[220px]">
              <Label className="text-xs text-muted-foreground">Caută</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Nume sau email…"
                  className="pl-8"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Organizație</Label>
              <Select value={orgFilter} onValueChange={setOrgFilter}>
                <SelectTrigger className="h-9 w-[210px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Toate</SelectItem>
                  {organizations.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Rol</Label>
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="h-9 w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Toate rolurile</SelectItem>
                  {ROLE_ORDER.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLES[r].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Status</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-9 w-[150px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Toate</SelectItem>
                  <SelectItem value="ACTIVE">Activ</SelectItem>
                  <SelectItem value="INACTIVE">Inactiv</SelectItem>
                  <SelectItem value="INVITED">Invitat</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="ml-auto text-sm text-muted-foreground">
              {filtered.length} / {list.length} utilizatori
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Toți utilizatorii</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Utilizator</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Organizație</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Ultima autentificare</TableHead>
                <TableHead>Data creare</TableHead>
                <TableHead className="text-right">Acțiuni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-sm text-muted-foreground py-8">
                    Niciun utilizator nu corespunde filtrelor.
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <Avatar className="h-8 w-8">
                        <AvatarFallback className="text-xs">
                          {u.avatar_initials}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <div className="font-medium text-foreground">{u.name}</div>
                        <div className="text-xs text-muted-foreground">{u.email}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{ROLES[u.role].label}</Badge>
                  </TableCell>
                  <TableCell className="text-sm">{orgName(u.organization_id)}</TableCell>
                  <TableCell>
                    <Badge className={STATUS_BADGE[u.status]}>{STATUS_LABEL[u.status]}</Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {u.last_active ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                    {format(new Date(u.created_at), "dd MMM yyyy")}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditing({ ...u })}>
                        <Pencil className="h-3.5 w-3.5" />
                        Editează
                      </Button>
                      {u.status === "ACTIVE" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50 hover:text-red-800"
                          onClick={() => toggleStatus(u)}
                        >
                          Dezactivează
                        </Button>
                      ) : u.status === "INACTIVE" ? (
                        <Button
                          size="sm"
                          className="bg-green-600 hover:bg-green-700 text-white"
                          onClick={() => toggleStatus(u)}
                        >
                          Activează
                        </Button>
                      ) : null}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => resetPassword(u)}>
                            <KeyRound className="h-4 w-4" />
                            Resetează parolă
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-red-600 dark:text-red-300 focus:text-red-700"
                            onClick={() => setDeleting(u)}
                          >
                            <Trash2 className="h-4 w-4" />
                            Șterge utilizator
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} onInvite={handleInvite} />

      {editing && (
        <EditDialog
          open={!!editing}
          onOpenChange={(v) => !v && setEditing(null)}
          value={editing}
          onChange={setEditing}
          onSave={handleSaveEdit}
        />
      )}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ștergi acest utilizator?</AlertDialogTitle>
            <AlertDialogDescription>
              Vei șterge contul lui <strong className="text-foreground">{deleting?.name}</strong> (
              {deleting?.email}). Această acțiune nu poate fi anulată.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anulează</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={deleteUser}
            >
              Șterge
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
  onInvite: (data: {
    email: string;
    role: Role;
    organization_id: string;
    message: string;
  }) => void;
}

function InviteDialog({ open, onOpenChange, onInvite }: InviteDialogProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("AGENT");
  const [orgId, setOrgId] = useState(organizations[0]?.id ?? "");
  const [message, setMessage] = useState("");

  const reset = () => {
    setEmail("");
    setRole("AGENT");
    setOrgId(organizations[0]?.id ?? "");
    setMessage("");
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
          <DialogTitle>Invită utilizator</DialogTitle>
          <DialogDescription>
            Trimite o invitație pe email. Utilizatorul își va seta parola la prima autentificare.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Email</Label>
            <Input
              type="email"
              placeholder="nume@exemplu.ro"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Rol</Label>
              <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INVITE_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLES[r].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Organizație</Label>
              <Select value={orgId} onValueChange={setOrgId}>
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
          <div className="space-y-1">
            <Label>Mesaj personal (opțional)</Label>
            <Textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Salut! Te invit să te alături echipei…"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Anulează
          </Button>
          <Button
            onClick={() => onInvite({ email, role, organization_id: orgId, message })}
          >
            Trimite invitație
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface EditDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  value: AdminUser;
  onChange: (u: AdminUser) => void;
  onSave: (u: AdminUser) => void;
}

function EditDialog({ open, onOpenChange, value, onChange, onSave }: EditDialogProps) {
  const [originalOrg] = useState(value.organization_id);
  const set = <K extends keyof AdminUser>(k: K, v: AdminUser[K]) =>
    onChange({ ...value, [k]: v });
  const orgChanged = value.organization_id !== originalOrg;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editează utilizator</DialogTitle>
          <DialogDescription>
            Modifică datele și permisiunile contului.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Nume</Label>
            <Input value={value.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Email</Label>
            <Input value={value.email} readOnly className="bg-muted/50" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Rol</Label>
              <Select value={value.role} onValueChange={(v) => set("role", v as Role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_ORDER.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLES[r].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Organizație</Label>
              <Select
                value={value.organization_id}
                onValueChange={(v) => set("organization_id", v)}
              >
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
          {orgChanged && (
            <div className="flex items-start gap-2 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-2.5 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>
                Atenție: utilizatorul va pierde accesul la datele organizației curente.
              </span>
            </div>
          )}
          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <Label className="text-sm">Status cont</Label>
              <p className="text-xs text-muted-foreground">
                Dezactivează pentru a bloca login-ul.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {value.status === "ACTIVE" ? "Activ" : value.status === "INVITED" ? "Invitat" : "Inactiv"}
              </span>
              <Switch
                checked={value.status === "ACTIVE"}
                onCheckedChange={(c) => set("status", c ? "ACTIVE" : "INACTIVE")}
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Anulează
          </Button>
          <Button onClick={() => onSave(value)}>Salvează modificările</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

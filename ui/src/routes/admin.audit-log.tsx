import { useMemo, useState, Fragment } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import { CalendarIcon, ChevronDown, ChevronRight, X } from "lucide-react";
import { useTranslation } from "react-i18next";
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
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ROLES, type Role } from "@/lib/roles";

export const Route = createFileRoute("/admin/audit-log")({
  component: AuditLogPage,
});

type ActionType =
  | "LISTING_SUBMITTED"
  | "LISTING_APPROVED"
  | "LISTING_RETURNED"
  | "LISTING_PUBLISHED"
  | "PROPERTY_ADDED"
  | "USER_ROLE_CHANGED"
  | "USER_ACTIVATED"
  | "USER_DEACTIVATED"
  | "OTA_SYNC_ERROR"
  | "LOGIN";

const ACTION_TYPES: ActionType[] = [
  "LISTING_SUBMITTED",
  "LISTING_APPROVED",
  "LISTING_RETURNED",
  "LISTING_PUBLISHED",
  "PROPERTY_ADDED",
  "USER_ROLE_CHANGED",
  "USER_ACTIVATED",
  "USER_DEACTIVATED",
  "OTA_SYNC_ERROR",
  "LOGIN",
];

interface AuditEntry {
  id: string;
  timestamp: string; // ISO
  user: string;
  role: Role | "SYSTEM";
  action: ActionType;
  resource: string;
  description: string;
  details: Record<string, string>;
}

const ENTRIES: AuditEntry[] = [
  {
    id: "log-1",
    timestamp: "2025-05-15T14:32:00",
    user: "Ion Popescu",
    role: "AGENT",
    action: "LISTING_SUBMITTED",
    resource: "Listing #L-204 — Vila Oana",
    description: "Agent Ion Popescu a trimis listing-ul spre aprobare",
    details: { listing: "Vila Oana", checklist: "100%", note: "Toate documentele atașate" },
  },
  {
    id: "log-2",
    timestamp: "2025-05-15T13:18:00",
    user: "Maria Ionescu",
    role: "PUBLISHING_MANAGER",
    action: "LISTING_APPROVED",
    resource: "Listing #L-204 — Vila Oana",
    description: "Manager Maria Ionescu a aprobat listing-ul Vila Oana",
    details: { listing: "Vila Oana", agent: "Ion Popescu" },
  },
  {
    id: "log-3",
    timestamp: "2025-05-15T11:42:00",
    user: "Dan Georgescu",
    role: "OWNER",
    action: "PROPERTY_ADDED",
    resource: "Apartament Floreasca",
    description: "Owner Dan Georgescu a adăugat proprietatea Apartament Floreasca",
    details: { adresă: "Str. Borșa 12, București", tip: "Apartament", camere: "2" },
  },
  {
    id: "log-4",
    timestamp: "2025-05-15T10:05:00",
    user: "Cristian Dumitru",
    role: "PUBLISHING_MANAGER",
    action: "LISTING_PUBLISHED",
    resource: "Listing #L-198 — Studio Herăstrău",
    description: "Manager Cristian Dumitru a publicat listing-ul pe Booking și Airbnb",
    details: { canale: "Booking, Airbnb", preț: "320 RON/noapte" },
  },
  {
    id: "log-5",
    timestamp: "2025-05-15T09:14:00",
    user: "Maria Ionescu",
    role: "PUBLISHING_MANAGER",
    action: "LISTING_RETURNED",
    resource: "Listing #L-201 — Casă Sibiu",
    description: "Manager Maria Ionescu a returnat listing-ul la agent",
    details: { motiv: "Lipsesc fotografii pentru bucătărie", listing: "Casă Sibiu" },
  },
  {
    id: "log-6",
    timestamp: "2025-05-14T19:22:00",
    user: "Elena Vasile",
    role: "ORG_ADMIN",
    action: "USER_ROLE_CHANGED",
    resource: "Radu Marin",
    description: "Super User Elena Vasile a schimbat rolul lui Radu Marin în DEVELOPER",
    details: { de_la: "AGENT", la: "DEVELOPER" },
  },
  {
    id: "log-7",
    timestamp: "2025-05-14T17:50:00",
    user: "Sistem",
    role: "SYSTEM",
    action: "OTA_SYNC_ERROR",
    resource: "Booking.com",
    description: "Eroare de sincronizare cu Booking.com pentru Listing #L-187",
    details: { cod: "BKG-503", mesaj: "Service temporarily unavailable", retry: "automat în 10 min" },
  },
  {
    id: "log-8",
    timestamp: "2025-05-14T16:11:00",
    user: "Ana Marin",
    role: "AGENT",
    action: "LISTING_SUBMITTED",
    resource: "Listing #L-205 — Apartament Centrul Vechi",
    description: "Agent Ana Marin a trimis listing-ul spre aprobare",
    details: { listing: "Apartament Centrul Vechi", checklist: "98%" },
  },
  {
    id: "log-9",
    timestamp: "2025-05-14T14:00:00",
    user: "Elena Vasile",
    role: "ORG_ADMIN",
    action: "USER_ACTIVATED",
    resource: "Diana Toma",
    description: "Super User Elena Vasile a activat contul Dianei Toma",
    details: { rol: "PUBLISHING_MANAGER", organizație: "Sunset Apartments SRL" },
  },
  {
    id: "log-10",
    timestamp: "2025-05-14T11:32:00",
    user: "Mihai Georgescu",
    role: "OWNER",
    action: "PROPERTY_ADDED",
    resource: "Vila Snagov",
    description: "Owner Mihai Georgescu a adăugat proprietatea Vila Snagov",
    details: { adresă: "Lacul Snagov nr. 8", tip: "Vilă", oaspeți: "10" },
  },
  {
    id: "log-11",
    timestamp: "2025-05-14T09:45:00",
    user: "Cristian Dumitru",
    role: "PUBLISHING_MANAGER",
    action: "LISTING_APPROVED",
    resource: "Listing #L-199 — Studio Herăstrău",
    description: "Manager Cristian Dumitru a aprobat listing-ul Studio Herăstrău",
    details: { listing: "Studio Herăstrău", agent: "Maria Ionescu" },
  },
  {
    id: "log-12",
    timestamp: "2025-05-13T18:20:00",
    user: "Ion Popescu",
    role: "AGENT",
    action: "LOGIN",
    resource: "Dashboard Agent",
    description: "Agent Ion Popescu s-a autentificat în platformă",
    details: { ip: "82.76.123.45", browser: "Chrome 138 / macOS" },
  },
  {
    id: "log-13",
    timestamp: "2025-05-13T16:08:00",
    user: "Elena Vasile",
    role: "ORG_ADMIN",
    action: "USER_DEACTIVATED",
    resource: "Radu Marin",
    description: "Super User Elena Vasile a dezactivat contul lui Radu Marin",
    details: { motiv: "Inactiv > 30 zile" },
  },
  {
    id: "log-14",
    timestamp: "2025-05-13T13:45:00",
    user: "Maria Ionescu",
    role: "PUBLISHING_MANAGER",
    action: "LISTING_PUBLISHED",
    resource: "Listing #L-200 — Vila Oana sezon iarnă",
    description: "Manager Maria Ionescu a publicat pachetul de iarnă pentru Vila Oana",
    details: { canale: "Booking", preț: "480 RON/noapte" },
  },
  {
    id: "log-15",
    timestamp: "2025-05-13T11:00:00",
    user: "Andrei Popescu",
    role: "OWNER",
    action: "PROPERTY_ADDED",
    resource: "Cabană Predeal",
    description: "Owner Andrei Popescu a adăugat proprietatea Cabană Predeal",
    details: { adresă: "Str. Brad 22, Predeal", tip: "Vilă", camere: "5" },
  },
  {
    id: "log-16",
    timestamp: "2025-05-13T09:18:00",
    user: "Ana Marin",
    role: "AGENT",
    action: "LISTING_RETURNED",
    resource: "Listing #L-188 — Apartament Pipera",
    description: "Listing-ul Apartament Pipera a fost returnat agentului Ana Marin",
    details: { motiv: "Descrierea necesită minim 200 caractere" },
  },
  {
    id: "log-17",
    timestamp: "2025-05-12T17:55:00",
    user: "Sistem",
    role: "SYSTEM",
    action: "OTA_SYNC_ERROR",
    resource: "Airbnb",
    description: "Sincronizare eșuată cu Airbnb pentru calendarul Vila Oana",
    details: { cod: "ABNB-401", mesaj: "Token expirat", acțiune: "necesită reconectare" },
  },
  {
    id: "log-18",
    timestamp: "2025-05-12T15:30:00",
    user: "Cristian Dumitru",
    role: "PUBLISHING_MANAGER",
    action: "LISTING_APPROVED",
    resource: "Listing #L-197 — Casă tradițională Sibiu",
    description: "Manager Cristian Dumitru a aprobat listing-ul Casă Sibiu",
    details: { listing: "Casă tradițională Sibiu", agent: "Ana Marin" },
  },
  {
    id: "log-19",
    timestamp: "2025-05-12T12:14:00",
    user: "Maria Ionescu",
    role: "AGENT",
    action: "LISTING_SUBMITTED",
    resource: "Listing #L-203 — Studio Cluj",
    description: "Agent Maria Ionescu a trimis listing-ul Studio Cluj spre aprobare",
    details: { listing: "Studio Cluj", checklist: "100%" },
  },
  {
    id: "log-20",
    timestamp: "2025-05-12T08:42:00",
    user: "Elena Vasile",
    role: "ORG_ADMIN",
    action: "LOGIN",
    resource: "Panou Admin",
    description: "Super User Elena Vasile s-a autentificat în panoul de admin",
    details: { ip: "188.27.55.12", browser: "Firefox 142 / Linux" },
  },
];

function AuditLogPage() {
  const { t } = useTranslation();
  const roleLabel = (r: Role | "SYSTEM") =>
    r === "SYSTEM" ? t("audit.system") : t(`roles.${r}`, ROLES[r].label);
  const actionLabel = (a: ActionType) => t(`audit.actions.${a}`);

  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [actionFilter, setActionFilter] = useState<string>("ALL");
  const [from, setFrom] = useState<Date | undefined>();
  const [to, setTo] = useState<Date | undefined>();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filtered = useMemo(() => {
    return ENTRIES.filter((e) => {
      if (roleFilter !== "ALL" && e.role !== roleFilter) return false;
      if (actionFilter !== "ALL" && e.action !== actionFilter) return false;
      const ts = new Date(e.timestamp);
      if (from && ts < from) return false;
      if (to) {
        const end = new Date(to);
        end.setHours(23, 59, 59, 999);
        if (ts > end) return false;
      }
      return true;
    });
  }, [roleFilter, actionFilter, from, to]);

  const resetFilters = () => {
    setRoleFilter("ALL");
    setActionFilter("ALL");
    setFrom(undefined);
    setTo(undefined);
  };

  const filtersActive =
    roleFilter !== "ALL" ||
    actionFilter !== "ALL" ||
    from !== undefined ||
    to !== undefined;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("audit.title")}
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          {t("audit.subtitle")}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("audit.filters")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">{t("audit.role")}</label>
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="h-9 w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("audit.allRoles")}</SelectItem>
                  <SelectItem value="OWNER">{t("roles.OWNER")}</SelectItem>
                  <SelectItem value="AGENT">{t("roles.AGENT")}</SelectItem>
                  <SelectItem value="PUBLISHING_MANAGER">{t("roles.PUBLISHING_MANAGER")}</SelectItem>
                  <SelectItem value="ORG_ADMIN">{t("roles.ORG_ADMIN")}</SelectItem>
                  <SelectItem value="DEVELOPER">{t("roles.DEVELOPER")}</SelectItem>
                  <SelectItem value="SYSTEM">{t("audit.system")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">{t("audit.actionType")}</label>
              <Select value={actionFilter} onValueChange={setActionFilter}>
                <SelectTrigger className="h-9 w-[220px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("audit.allActions")}</SelectItem>
                  {ACTION_TYPES.map((a) => (
                    <SelectItem key={a} value={a}>
                      {actionLabel(a)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">{t("audit.from")}</label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "h-9 w-[170px] justify-start text-left font-normal",
                      !from && "text-muted-foreground",
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {from ? format(from, "dd MMM yyyy") : t("audit.pickDate")}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={from}
                    onSelect={setFrom}
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">{t("audit.to")}</label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "h-9 w-[170px] justify-start text-left font-normal",
                      !to && "text-muted-foreground",
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {to ? format(to, "dd MMM yyyy") : t("audit.pickDate")}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={to}
                    onSelect={setTo}
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            </div>

            {filtersActive && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="h-9"
              >
                <X className="h-4 w-4 mr-1" />
                {t("audit.reset")}
              </Button>
            )}

            <div className="ml-auto text-sm text-muted-foreground">
              {t("audit.countOf", { shown: filtered.length, total: ENTRIES.length })}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("audit.entries")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                <TableHead>{t("audit.timestamp")}</TableHead>
                <TableHead>{t("audit.user")}</TableHead>
                <TableHead>{t("audit.role")}</TableHead>
                <TableHead>{t("audit.action")}</TableHead>
                <TableHead>{t("audit.resource")}</TableHead>
                <TableHead>{t("audit.details")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="text-center text-sm text-muted-foreground py-8"
                  >
                    {t("audit.noEntries")}
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((e) => {
                const isOpen = expanded.has(e.id);
                return (
                  <Fragment key={e.id}>
                    <TableRow
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => toggle(e.id)}
                    >
                      <TableCell>
                        {isOpen ? (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                        {format(new Date(e.timestamp), "dd MMM yyyy HH:mm")}
                      </TableCell>
                      <TableCell className="text-sm font-medium text-foreground">
                        {e.user}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{roleLabel(e.role)}</Badge>
                      </TableCell>
                      <TableCell>
                        {e.action === "OTA_SYNC_ERROR" ? (
                          <Badge className="bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 hover:bg-red-100">
                            {actionLabel(e.action)}
                          </Badge>
                        ) : e.action === "LISTING_RETURNED" ? (
                          <Badge className="bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 hover:bg-orange-100">
                            {actionLabel(e.action)}
                          </Badge>
                        ) : (
                          <Badge variant="outline">
                            {actionLabel(e.action)}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {e.resource}
                      </TableCell>
                      <TableCell className="text-sm max-w-[280px] truncate">
                        {e.description}
                      </TableCell>
                    </TableRow>
                    {isOpen && (
                      <TableRow className="bg-muted/30 hover:bg-muted/30">
                        <TableCell />
                        <TableCell colSpan={6} className="py-4">
                          <div className="rounded-md border bg-background p-4 space-y-3">
                            <div>
                              <div className="text-xs uppercase tracking-wide text-muted-foreground">
                                {t("audit.fullDescription")}
                              </div>
                              <div className="mt-1 text-sm text-foreground">
                                {e.description}
                              </div>
                            </div>
                            <div>
                              <div className="text-xs uppercase tracking-wide text-muted-foreground">
                                {t("audit.metadata")}
                              </div>
                              <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                                {Object.entries(e.details).map(([k, v]) => (
                                  <div key={k} className="flex gap-2">
                                    <dt className="text-muted-foreground capitalize min-w-[110px]">
                                      {k.replace(/_/g, " ")}:
                                    </dt>
                                    <dd className="text-foreground">{v}</dd>
                                  </div>
                                ))}
                                <div className="flex gap-2">
                                  <dt className="text-muted-foreground min-w-[110px]">
                                    ID:
                                  </dt>
                                  <dd className="text-foreground font-mono text-xs">
                                    {e.id}
                                  </dd>
                                </div>
                              </dl>
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

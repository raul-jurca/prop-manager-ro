import { Fragment, useState } from "react";
import { format } from "date-fns";
import { enUS, ro } from "date-fns/locale";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TableSkeleton } from "@/components/ui/loading-skeletons";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { useAuditLog } from "@/hooks/queries/use-audit";
import { useOrganizations } from "@/hooks/queries/use-organizations";
import {
  AUDIT_ACTIONS,
  auditActionLabel,
  auditDetails,
  auditResource,
  auditSummary,
  auditTone,
  type AuditTone,
} from "@/lib/audit-display";
import { ROLE_ORDER } from "@/lib/roles";
import type { AuditLogEntry, AuditRoleFilter } from "@/types/audit.types";

const AUDIT_PAGE_SIZE = 20;

const ALL = "ALL";

const TONE_CLASS: Record<AuditTone, string> = {
  error:
    "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 hover:bg-red-100 border-transparent",
  warning:
    "bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 hover:bg-orange-100 border-transparent",
  neutral: "",
};

interface AuditLogViewProps {
  /** SYSADMIN `/system/audit`: filter by organization and show the organization column. */
  showOrganizationFilter?: boolean;
  /**
   * Controlled organization filter (e.g. the `?organizationId=` search param). When
   * `onOrganizationIdChange` is given the caller owns the value; otherwise it is local state.
   */
  organizationId?: string;
  onOrganizationIdChange?: (organizationId: string | undefined) => void;
  /** Extra class for portaled menus/popovers (e.g. `dark` on the system shell). */
  popoverClassName?: string;
}

interface DateFilterProps {
  label: string;
  value: Date | undefined;
  onChange: (value: Date | undefined) => void;
  /** Days outside [min, max] cannot be picked, so From never ends up after To. */
  min?: Date;
  max?: Date;
  popoverClassName?: string;
}

const dateLocale = (language: string) => (language.startsWith("ro") ? ro : enUS);

function DateFilter({ label, value, onChange, min, max, popoverClassName }: DateFilterProps) {
  const { t, i18n } = useTranslation();
  return (
    <div className="space-y-1">
      <label className="block text-xs text-muted-foreground">{label}</label>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className={cn(
              "h-9 w-[170px] justify-start text-left font-normal",
              !value && "text-muted-foreground",
            )}
          >
            <CalendarIcon className="mr-2 h-4 w-4" />
            {value
              ? format(value, "dd MMM yyyy", { locale: dateLocale(i18n.language) })
              : t("audit.pickDate")}
          </Button>
        </PopoverTrigger>
        <PopoverContent className={cn("w-auto p-0", popoverClassName)} align="start">
          <Calendar
            mode="single"
            selected={value}
            onSelect={onChange}
            disabled={[...(min ? [{ before: min }] : []), ...(max ? [{ after: max }] : [])]}
            className="p-3 pointer-events-auto"
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** The audit log (filters + paginated table), shared by `/admin/audit-log` and `/system/audit`. */
export function AuditLogView({
  showOrganizationFilter = false,
  organizationId: organizationIdProp,
  onOrganizationIdChange,
  popoverClassName,
}: AuditLogViewProps) {
  const { t, i18n } = useTranslation();
  const [role, setRole] = useState<AuditRoleFilter | typeof ALL>(ALL);
  const [action, setAction] = useState<string>(ALL);
  const [localOrganizationId, setLocalOrganizationId] = useState<string>(ALL);
  const [from, setFrom] = useState<Date | undefined>();
  const [to, setTo] = useState<Date | undefined>();
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const organizationId = onOrganizationIdChange ? (organizationIdProp ?? ALL) : localOrganizationId;
  const setOrganizationId = (value: string) => {
    if (onOrganizationIdChange) onOrganizationIdChange(value === ALL ? undefined : value);
    else setLocalOrganizationId(value);
  };
  // A controlled value can change from outside (a link, back/forward): start again from page 1.
  const [pagedOrganizationId, setPagedOrganizationId] = useState(organizationId);
  if (pagedOrganizationId !== organizationId) {
    setPagedOrganizationId(organizationId);
    setPage(1);
  }

  const auditQuery = useAuditLog({
    page,
    limit: AUDIT_PAGE_SIZE,
    role: role === ALL ? undefined : role,
    action: action === ALL ? undefined : action,
    organizationId: organizationId === ALL ? undefined : organizationId,
    from,
    to,
  });
  const orgsQuery = useOrganizations({ enabled: showOrganizationFilter });

  /** Every filter change starts again from page 1. */
  const withReset =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const resetFilters = () => {
    setRole(ALL);
    setAction(ALL);
    setOrganizationId(ALL);
    setFrom(undefined);
    setTo(undefined);
    setPage(1);
  };

  const filtersActive = role !== ALL || action !== ALL || organizationId !== ALL || !!from || !!to;

  const roleLabel = (entry: AuditLogEntry) =>
    entry.actor ? t(`roles.${entry.actor.role}`) : t("audit.system");

  const data = auditQuery.data;
  const total = data?.meta.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const rows = data?.data ?? [];
  // The page actually on screen: with keepPreviousData it lags `page` while the next one loads.
  const shownPage = data?.meta.page ?? page;
  const firstShown = rows.length ? (shownPage - 1) * AUDIT_PAGE_SIZE + 1 : 0;
  const columns = showOrganizationFilter ? 8 : 7;
  const organizations = orgsQuery.data ?? [];
  // Keep the trigger labelled while the list loads or when the linked id is not in it.
  const unlistedOrganization =
    organizationId !== ALL && !organizations.some((org) => org.id === organizationId)
      ? {
          id: organizationId,
          name: orgsQuery.isPending
            ? t("common.loading")
            : (rows.find((e) => e.organization_id === organizationId)?.organization?.name ??
              organizationId),
        }
      : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("audit.filters")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3">
            {showOrganizationFilter && (
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">{t("audit.organization")}</label>
                <Select value={organizationId} onValueChange={withReset(setOrganizationId)}>
                  <SelectTrigger className="h-9 w-[220px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className={popoverClassName}>
                    <SelectItem value={ALL}>{t("audit.allOrganizations")}</SelectItem>
                    {unlistedOrganization && (
                      <SelectItem value={unlistedOrganization.id}>
                        {unlistedOrganization.name}
                      </SelectItem>
                    )}
                    {organizations.map((org) => (
                      <SelectItem key={org.id} value={org.id}>
                        {org.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">{t("audit.role")}</label>
              <Select
                value={role}
                onValueChange={withReset((v: string) => setRole(v as AuditRoleFilter))}
              >
                <SelectTrigger className="h-9 w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className={popoverClassName}>
                  <SelectItem value={ALL}>{t("audit.allRoles")}</SelectItem>
                  {ROLE_ORDER.map((r) => (
                    <SelectItem key={r} value={r}>
                      {t(`roles.${r}`)}
                    </SelectItem>
                  ))}
                  <SelectItem value="SYSTEM">{t("audit.system")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">{t("audit.actionType")}</label>
              <Select value={action} onValueChange={withReset(setAction)}>
                <SelectTrigger className="h-9 w-[220px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className={popoverClassName}>
                  <SelectItem value={ALL}>{t("audit.allActions")}</SelectItem>
                  {AUDIT_ACTIONS.map((a) => (
                    <SelectItem key={a} value={a}>
                      {auditActionLabel(a, i18n)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DateFilter
              label={t("audit.from")}
              value={from}
              onChange={withReset(setFrom)}
              max={to}
              popoverClassName={popoverClassName}
            />
            <DateFilter
              label={t("audit.to")}
              value={to}
              onChange={withReset(setTo)}
              min={from}
              popoverClassName={popoverClassName}
            />

            {filtersActive && (
              <Button variant="ghost" size="sm" onClick={resetFilters} className="h-9">
                <X className="h-4 w-4 mr-1" />
                {t("audit.reset")}
              </Button>
            )}

            {data && (
              <div className="ml-auto text-sm text-muted-foreground">
                {t("audit.range", {
                  from: firstShown,
                  to: firstShown ? firstShown + rows.length - 1 : 0,
                  total,
                })}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("audit.entries")}</CardTitle>
        </CardHeader>
        <CardContent>
          {auditQuery.isPending ? (
            <TableSkeleton columns={columns} rows={8} />
          ) : auditQuery.isError && !data ? (
            <QueryErrorState onRetry={() => void auditQuery.refetch()} />
          ) : (
            <>
              <Table className={cn(auditQuery.isPlaceholderData && "opacity-60")}>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8" />
                    <TableHead>{t("audit.timestamp")}</TableHead>
                    <TableHead>{t("audit.user")}</TableHead>
                    <TableHead>{t("audit.role")}</TableHead>
                    {showOrganizationFilter && <TableHead>{t("audit.organization")}</TableHead>}
                    <TableHead>{t("audit.action")}</TableHead>
                    <TableHead>{t("audit.resource")}</TableHead>
                    <TableHead>{t("audit.details")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={columns}
                        className="text-center text-sm text-muted-foreground py-8"
                      >
                        {t("audit.noEntries")}
                      </TableCell>
                    </TableRow>
                  )}
                  {rows.map((e) => {
                    const isOpen = expanded.has(e.id);
                    const summary = auditSummary(e, i18n);
                    const tone = auditTone(e.action);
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
                            {format(new Date(e.created_at), "dd MMM yyyy HH:mm", {
                              locale: dateLocale(i18n.language),
                            })}
                          </TableCell>
                          <TableCell className="text-sm font-medium text-foreground">
                            {e.actor?.name ?? t("audit.system")}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary">{roleLabel(e)}</Badge>
                          </TableCell>
                          {showOrganizationFilter && (
                            <TableCell className="text-sm text-muted-foreground">
                              {e.organization?.name ?? "—"}
                            </TableCell>
                          )}
                          <TableCell>
                            <Badge
                              variant={tone === "neutral" ? "outline" : "default"}
                              className={TONE_CLASS[tone]}
                            >
                              {auditActionLabel(e.action, i18n)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {auditResource(e)}
                          </TableCell>
                          <TableCell className="text-sm max-w-[280px] truncate">
                            {summary}
                          </TableCell>
                        </TableRow>
                        {isOpen && (
                          <TableRow className="bg-muted/30 hover:bg-muted/30">
                            <TableCell />
                            <TableCell colSpan={columns - 1} className="py-4">
                              <div className="rounded-md border bg-background p-4 space-y-3">
                                <div>
                                  <div className="text-xs uppercase tracking-wide text-muted-foreground">
                                    {t("audit.fullDescription")}
                                  </div>
                                  <div className="mt-1 text-sm text-foreground">{summary}</div>
                                </div>
                                <div>
                                  <div className="text-xs uppercase tracking-wide text-muted-foreground">
                                    {t("audit.metadata")}
                                  </div>
                                  <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                                    {auditDetails(e).map((d, i) => (
                                      // Labels can repeat (e.g. an `ip` key in `after` plus the request IP).
                                      <div key={i} className="flex gap-2">
                                        <dt className="text-muted-foreground min-w-[110px]">
                                          {d.labelKey ? t(d.labelKey) : d.label.replace(/_/g, " ")}:
                                        </dt>
                                        <dd className="text-foreground break-all">{d.value}</dd>
                                      </div>
                                    ))}
                                    <div className="flex gap-2">
                                      <dt className="text-muted-foreground min-w-[110px]">
                                        {t("audit.id")}:
                                      </dt>
                                      <dd className="text-foreground font-mono text-xs">{e.id}</dd>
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

              {total > AUDIT_PAGE_SIZE && (
                <div className="mt-4 flex items-center justify-end gap-3 text-sm">
                  <span className="text-muted-foreground">
                    {t("audit.pageOf", { page: shownPage, pages: pageCount })}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    {t("common.previous")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= pageCount || auditQuery.isPlaceholderData}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    {t("common.next")}
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

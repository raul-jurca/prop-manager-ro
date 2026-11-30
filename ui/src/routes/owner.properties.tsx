import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation, Trans } from "react-i18next";
import { toast } from "sonner";
import { Bed, LayoutGrid, MapPin, Maximize, Plus, Rows3, Search, Send, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

import { ListingStatusBadge } from "@/components/listings/listing-status-badge";
import { AddPropertyDialog } from "@/components/properties/add-property-dialog";
import { QueryErrorState } from "@/components/shared/query-error-state";

import { useAuth } from "@/lib/auth-context";
import { startThreadErrorMessage } from "@/lib/mutation-errors";
import { useStartThread } from "@/hooks/queries/use-messages";
import { useProperties } from "@/hooks/queries/use-properties";
import { useListings } from "@/hooks/queries/use-listings";
import { useBookingCalendar } from "@/hooks/queries/use-bookings";
import { monthRange } from "@/lib/booking-calendar";
import { retryFailed } from "@/lib/query-retry";
import { latestListingByProperty } from "@/lib/dashboard-rows";
import { ownerPropertyStats, type OwnerPropertyStats } from "@/lib/owner-properties";
import type { ListingStatus } from "@/types/listing.types";
import type { Property } from "@/types/property.types";

export const Route = createFileRoute("/owner/properties")({
  component: OwnerPropertiesPage,
});

type ViewMode = "card" | "table";
const VIEW_STORAGE_KEY = "owner-properties-view";

const STATUS_FILTER_VALUES = [
  { value: "all", labelKey: "property.filters.all" },
  { value: "ACTIVE", labelKey: "property.filters.active" },
  { value: "ONBOARDING", labelKey: "property.filters.inApproval" },
  { value: "INACTIVE", labelKey: "property.filters.suspended" },
] as const;

const CITY_FILTERS = ["Toate", "Cluj-Napoca", "București", "Brașov", "Timișoara"];

const ronFormatter = new Intl.NumberFormat("ro-RO");

/** What a card / row / the details dialog shows beyond the property; `null` = "—" (loading or failed). */
interface PropertyFigures {
  listingStatus: ListingStatus | null;
  /** The current month, the same numbers as `/owner/calendar`. */
  stats: OwnerPropertyStats | null;
}

type FiguresOf = (propertyId: string) => PropertyFigures;

const NO_VALUE = "—";

const occupancyText = (stats: OwnerPropertyStats | null) =>
  stats ? `${stats.occupancy}%` : NO_VALUE;
const revenueText = (stats: OwnerPropertyStats | null) =>
  stats ? `${ronFormatter.format(stats.revenue)} RON` : NO_VALUE;

function OwnerPropertiesPage() {
  const { t } = useTranslation();
  const { currentUser, role } = useAuth();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [cityFilter, setCityFilter] = useState<string>("Toate");
  const [addOpen, setAddOpen] = useState(false);
  const [contactProp, setContactProp] = useState<Property | null>(null);
  const [detailsProp, setDetailsProp] = useState<Property | null>(null);
  const [view, setView] = useState<ViewMode>(() => {
    if (typeof window === "undefined") return "card";
    const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return saved === "table" ? "table" : "card";
  });
  // The API scopes properties and listings to the signed-in owner; the demo store holds every owner's.
  const propertiesQuery = useProperties();
  const listingsQuery = useListings();
  // The current month for every property in one call, as on `/owner/calendar`.
  const [today] = useState(() => new Date());
  const year = today.getFullYear();
  const month = today.getMonth();
  const range = useMemo(() => monthRange(year, month), [year, month]);
  const calendarQuery = useBookingCalendar(range);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(VIEW_STORAGE_KEY, view);
    }
  }, [view]);

  const ownerProps = useMemo(
    () => (propertiesQuery.data ?? []).filter((p) => p.owner_id === currentUser.id),
    [propertiesQuery.data, currentUser.id],
  );

  const latestListings = useMemo(
    () => (listingsQuery.data ? latestListingByProperty(listingsQuery.data) : null),
    [listingsQuery.data],
  );
  const stats = useMemo(
    () =>
      calendarQuery.data
        ? ownerPropertyStats(
            calendarQuery.data.bookings,
            ownerProps.map((p) => p.id),
            year,
            month,
          )
        : null,
    [calendarQuery.data, ownerProps, year, month],
  );
  const figuresOf: FiguresOf = (id) => ({
    // Listings loaded: the latest listing's status, DRAFT when the property has none.
    listingStatus: latestListings ? (latestListings.get(id)?.status ?? "DRAFT") : null,
    stats: stats?.get(id) ?? null,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ownerProps.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !p.address.toLowerCase().includes(q)) {
        return false;
      }
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (cityFilter !== "Toate" && p.city !== cityFilter) return false;
      return true;
    });
  }, [ownerProps, search, statusFilter, cityFilter]);

  if (role !== "OWNER") {
    return (
      <EmptyState
        title={t("common.accessRestricted")}
        description={t("common.accessRestrictedOwner")}
        action={
          <Button variant="outline" onClick={() => navigate({ to: "/" })}>
            {t("common.backToDashboard")}
          </Button>
        }
      />
    );
  }

  const viewToggleLabel = view === "card" ? t("property.tableView") : t("property.cardView");

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("property.myProperties")}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{t("property.subtitleOwner")}</p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" />
          {t("property.addProperty")}
        </Button>
      </div>

      {propertiesQuery.isError ? (
        <QueryErrorState onRetry={() => void propertiesQuery.refetch()} />
      ) : propertiesQuery.isPending ? (
        <>
          <FilterBarSkeleton />
          {view === "card" ? <PropertyCardSkeletonGrid /> : <PropertyTableSkeleton />}
        </>
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder={t("property.searchPlaceholder")}
                  className="pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="md:w-[180px]">
                  <SelectValue placeholder={t("property.filters.statusPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_FILTER_VALUES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {t(s.labelKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={cityFilter} onValueChange={setCityFilter}>
                <SelectTrigger className="md:w-[180px]">
                  <SelectValue placeholder={t("property.filters.cityPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {CITY_FILTERS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c === "Toate" ? t("property.filters.cityAll") : c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <TooltipProvider delayDuration={200}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="md:ml-auto shrink-0"
                      aria-label={viewToggleLabel}
                      onClick={() => setView(view === "card" ? "table" : "card")}
                    >
                      {view === "card" ? (
                        <Rows3 className="h-4 w-4" />
                      ) : (
                        <LayoutGrid className="h-4 w-4" />
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{viewToggleLabel}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </CardContent>
          </Card>

          {/* The list still renders; the status / occupancy / revenue show "—" until a retry. */}
          {(listingsQuery.isError || calendarQuery.isError) && (
            <QueryErrorState onRetry={retryFailed(listingsQuery, calendarQuery)} />
          )}

          <div className="text-sm text-muted-foreground">
            {t("property.countFound", { count: filtered.length })}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title={t("property.noneFound")}
              description={t("property.noneFoundDesc")}
            />
          ) : view === "card" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((p) => (
                <PropertyCard
                  key={p.id}
                  property={p}
                  figures={figuresOf(p.id)}
                  onContact={() => setContactProp(p)}
                  onDetails={() => setDetailsProp(p)}
                />
              ))}
            </div>
          ) : (
            <PropertyTable
              rows={filtered}
              figuresOf={figuresOf}
              onContact={(p) => setContactProp(p)}
              onDetails={(p) => setDetailsProp(p)}
            />
          )}
        </>
      )}

      <AddPropertyDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        ownerId={currentUser.id}
        organizationId={currentUser.organization_id}
      />

      <ContactAgentDialog
        property={contactProp}
        onOpenChange={(open) => !open && setContactProp(null)}
      />

      <PropertyDetailsDialog
        property={detailsProp}
        figuresOf={figuresOf}
        onOpenChange={(open) => !open && setDetailsProp(null)}
      />
    </div>
  );
}

interface PropertyCardProps {
  property: Property;
  figures: PropertyFigures;
  onContact: () => void;
  onDetails: () => void;
}

function PropertyCard({ property, figures, onContact, onDetails }: PropertyCardProps) {
  const { t } = useTranslation();
  const { listingStatus, stats } = figures;

  return (
    <Card className="overflow-hidden flex flex-col">
      <img
        src={property.thumbnail_url}
        alt={property.name}
        className="h-[180px] w-full object-cover"
        loading="lazy"
      />
      <CardContent className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-foreground leading-tight">{property.name}</h3>
          <p className="text-sm text-muted-foreground">{property.address}</p>
        </div>

        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Bed className="h-4 w-4" />
            {t("property.card.rooms", { count: property.rooms ?? 0 })}
          </span>
          <span className="inline-flex items-center gap-1">
            <Users className="h-4 w-4" />
            {t("property.card.guests", { count: property.max_guests ?? 0 })}
          </span>
          <span className="inline-flex items-center gap-1">
            <Maximize className="h-4 w-4" />
            {t("property.card.sqm", { value: property.floor_area ?? 0 })}
          </span>
        </div>

        <ListingStatusCell status={listingStatus} className="w-fit" />

        <div className="space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{t("property.card.occupancyThisMonth")}</span>
            <span className="tabular-nums font-medium text-foreground">{occupancyText(stats)}</span>
          </div>
          <Progress value={stats?.occupancy ?? 0} className="h-1.5" />
        </div>

        <div className="text-sm font-semibold text-emerald-600">
          {stats
            ? t("property.card.revenue", { value: ronFormatter.format(stats.revenue) })
            : NO_VALUE}
        </div>

        <div className="mt-auto flex gap-2 pt-2">
          <Button variant="outline" size="sm" className="flex-1" onClick={onDetails}>
            {t("property.viewDetails")}
          </Button>
          <Button variant="secondary" size="sm" className="flex-1" onClick={onContact}>
            {t("property.contactAgent")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

interface PropertyTableProps {
  rows: Property[];
  figuresOf: FiguresOf;
  onContact: (p: Property) => void;
  onDetails: (p: Property) => void;
}

function PropertyTable({ rows, figuresOf, onContact, onDetails }: PropertyTableProps) {
  const { t } = useTranslation();
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("property.table.property")}</TableHead>
              <TableHead>{t("property.table.city")}</TableHead>
              <TableHead className="text-right">{t("property.table.rooms")}</TableHead>
              <TableHead className="text-right">{t("property.table.guests")}</TableHead>
              <TableHead className="text-right">{t("property.table.area")}</TableHead>
              <TableHead>{t("property.table.status")}</TableHead>
              <TableHead className="w-[180px]">{t("property.table.occupancy")}</TableHead>
              <TableHead className="text-right">{t("property.table.revenue")}</TableHead>
              <TableHead className="text-right">{t("common.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((p) => {
              const { listingStatus, stats } = figuresOf(p.id);
              return (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <img
                        src={p.thumbnail_url}
                        alt={p.name}
                        className="h-10 w-10 rounded-md object-cover"
                        loading="lazy"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-foreground truncate">{p.name}</div>
                        <div className="text-xs text-muted-foreground truncate">{p.address}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{p.city}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.rooms ?? 0}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.max_guests ?? 0}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {t("property.card.sqm", { value: p.floor_area ?? 0 })}
                  </TableCell>
                  <TableCell>
                    <ListingStatusCell status={listingStatus} />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Progress value={stats?.occupancy ?? 0} className="h-1.5 flex-1" />
                      <span className="text-xs tabular-nums text-foreground w-9 text-right">
                        {occupancyText(stats)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right text-sm font-semibold text-emerald-600 tabular-nums">
                    {revenueText(stats)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => onDetails(p)}>
                        {t("common.details")}
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => onContact(p)}>
                        {t("property.contact")}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

function FilterBarSkeleton() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
        <Skeleton className="h-9 flex-1" />
        <Skeleton className="h-9 md:w-[180px]" />
        <Skeleton className="h-9 md:w-[180px]" />
        <Skeleton className="h-9 w-9 md:ml-auto shrink-0" />
      </CardContent>
    </Card>
  );
}

function PropertyCardSkeletonGrid() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <Card key={i} className="overflow-hidden flex flex-col">
          <Skeleton className="h-[180px] w-full rounded-none" />
          <CardContent className="flex flex-1 flex-col gap-3 p-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <div className="flex gap-3">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-12" />
            </div>
            <Skeleton className="h-5 w-20 rounded-full" />
            <div className="space-y-1">
              <div className="flex justify-between">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-8" />
              </div>
              <Skeleton className="h-1.5 w-full" />
            </div>
            <Skeleton className="h-4 w-32" />
            <div className="mt-auto flex gap-2 pt-2">
              <Skeleton className="h-8 flex-1" />
              <Skeleton className="h-8 flex-1" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function PropertyTableSkeleton() {
  const { t } = useTranslation();
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("property.table.property")}</TableHead>
              <TableHead>{t("property.table.city")}</TableHead>
              <TableHead className="text-right">{t("property.table.rooms")}</TableHead>
              <TableHead className="text-right">{t("property.table.guests")}</TableHead>
              <TableHead className="text-right">{t("property.table.area")}</TableHead>
              <TableHead>{t("property.table.status")}</TableHead>
              <TableHead className="w-[180px]">{t("property.table.occupancy")}</TableHead>
              <TableHead className="text-right">{t("property.table.revenue")}</TableHead>
              <TableHead className="text-right">{t("common.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: 6 }).map((_, i) => (
              <TableRow key={i}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 rounded-md" />
                    <div className="space-y-2">
                      <Skeleton className="h-3 w-32" />
                      <Skeleton className="h-3 w-40" />
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <Skeleton className="h-3 w-20" />
                </TableCell>
                <TableCell className="text-right">
                  <Skeleton className="ml-auto h-3 w-6" />
                </TableCell>
                <TableCell className="text-right">
                  <Skeleton className="ml-auto h-3 w-6" />
                </TableCell>
                <TableCell className="text-right">
                  <Skeleton className="ml-auto h-3 w-10" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-5 w-16 rounded-full" />
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-1.5 flex-1" />
                    <Skeleton className="h-3 w-8" />
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <Skeleton className="ml-auto h-3 w-20" />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Skeleton className="h-8 w-16" />
                    <Skeleton className="h-8 w-24" />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

interface ContactAgentDialogProps {
  property: Property | null;
  onOpenChange: (open: boolean) => void;
}

function ContactAgentDialog({ property, onOpenChange }: ContactAgentDialogProps) {
  const { t } = useTranslation();
  const [message, setMessage] = useState("");
  const startThread = useStartThread();

  const handleSend = () => {
    if (!property || !message.trim()) return;
    // The API resolves the recipient: the agent of the property's most recently updated listing.
    startThread.mutate(
      { propertyId: property.id, body: message.trim() },
      {
        onSuccess: () => {
          toast.success(t("property.contactDialog.sentToast"), {
            description: t("property.contactDialog.sentDesc", { name: property.name }),
          });
          setMessage("");
          onOpenChange(false);
        },
        onError: (err) => toast.error(startThreadErrorMessage(err, t, "messages.noRecipientAgent")),
      },
    );
  };

  return (
    <Dialog
      open={!!property}
      onOpenChange={(open) => {
        // Stay open while sending, so the result always lands on the dialog it belongs to.
        if (startThread.isPending) return;
        if (!open) setMessage("");
        onOpenChange(open);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("property.contactDialog.title")}</DialogTitle>
        </DialogHeader>
        {property && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              <Trans
                i18nKey="property.contactDialog.body"
                values={{ name: property.name }}
                components={{ strong: <span className="font-medium text-foreground" /> }}
              />
            </p>
            <div className="space-y-2">
              <Label htmlFor="contact-message">{t("property.contactDialog.messageLabel")}</Label>
              <Textarea
                id="contact-message"
                rows={5}
                maxLength={4000}
                placeholder={t("property.contactDialog.messagePlaceholder")}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={startThread.isPending}
          >
            {t("common.cancel")}
          </Button>
          <Button onClick={handleSend} disabled={!message.trim() || startThread.isPending}>
            <Send className="h-4 w-4" />
            {t("common.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface PropertyDetailsDialogProps {
  property: Property | null;
  figuresOf: FiguresOf;
  onOpenChange: (open: boolean) => void;
}

function PropertyDetailsDialog({ property, figuresOf, onOpenChange }: PropertyDetailsDialogProps) {
  const { t } = useTranslation();
  if (!property) {
    return (
      <Dialog open={false} onOpenChange={onOpenChange}>
        <DialogContent />
      </Dialog>
    );
  }
  const { listingStatus, stats } = figuresOf(property.id);

  return (
    <Dialog open={!!property} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("property.detailsDialog.title")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex gap-4">
            <img
              src={property.thumbnail_url}
              alt={property.name}
              className="h-28 w-40 rounded-md object-cover"
              loading="lazy"
            />
            <div className="min-w-0 space-y-1">
              <h3 className="text-lg font-semibold text-foreground">{property.name}</h3>
              <p className="text-sm text-muted-foreground">{property.address}</p>
              <ListingStatusCell status={listingStatus} className="mt-1" />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <DetailSection title={t("property.detailsDialog.location")}>
              <DetailRow label={t("property.detailsDialog.city")} value={property.city} />
              <DetailRow label={t("property.detailsDialog.county")} value={property.county} />
              <DetailRow label={t("property.detailsDialog.address")} value={property.address} />
            </DetailSection>

            <DetailSection title={t("property.detailsDialog.specs")}>
              <DetailRow
                label={t("property.detailsDialog.type")}
                value={t(`property.propertyType.${property.property_type}`, property.property_type)}
              />
              <DetailRow
                label={t("property.detailsDialog.rooms")}
                value={String(property.rooms ?? 0)}
              />
              <DetailRow
                label={t("property.detailsDialog.bathrooms")}
                value={String(property.bathrooms ?? 0)}
              />
              <DetailRow
                label={t("property.detailsDialog.maxGuests")}
                value={String(property.max_guests ?? 0)}
              />
              <DetailRow
                label={t("property.detailsDialog.floorArea")}
                value={t("property.card.sqm", { value: property.floor_area ?? 0 })}
              />
            </DetailSection>

            <DetailSection
              title={t("property.detailsDialog.performance")}
              className="sm:col-span-2"
            >
              <DetailRow
                label={t("property.detailsDialog.occupancy")}
                value={occupancyText(stats)}
              />
              <DetailRow label={t("property.detailsDialog.revenue")} value={revenueText(stats)} />
            </DetailSection>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("property.detailsDialog.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DetailSection({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">
        {title}
      </h4>
      <div className="space-y-1.5 text-sm">{children}</div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground text-right">{value}</span>
    </div>
  );
}

/** The listing status badge, or "—" while the listings load (or failed). */
function ListingStatusCell({
  status,
  className,
}: {
  status: ListingStatus | null;
  className?: string;
}) {
  if (!status) return <span className="text-sm text-muted-foreground">{NO_VALUE}</span>;
  return <ListingStatusBadge status={status} className={className} />;
}

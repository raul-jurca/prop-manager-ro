import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/shared/query-error-state";
import { cn } from "@/lib/utils";

import { useAuth } from "@/lib/auth-context";
import { useProperties } from "@/hooks/queries/use-properties";
import { useBookingCalendar } from "@/hooks/queries/use-bookings";
import {
  blockOnDay,
  bookingOnDay,
  guestShort,
  monthRange,
  monthStats,
  occupancyPct,
  toYmd,
} from "@/lib/booking-calendar";
import { formatAmount } from "@/lib/format-amount";
import { formatDate } from "@/lib/format-date";
import type { Property } from "@/types/property.types";
import type { Booking, CalendarBlock } from "@/types/booking.types";

export const Route = createFileRoute("/owner/calendar")({
  component: OwnerCalendarPage,
});

/** Group rows by `property_id` (the calendar read covers every property of the owner). */
function byProperty<T extends { property_id: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.property_id);
    if (list) list.push(row);
    else map.set(row.property_id, [row]);
  }
  return map;
}

function OwnerCalendarPage() {
  const { t, i18n } = useTranslation();
  const { currentUser, role } = useAuth();
  const navigate = useNavigate();

  const monthNames = i18n.t("calendar.months", { returnObjects: true }) as string[];
  const dayNames = i18n.t("calendar.days", { returnObjects: true }) as string[];

  const today = useMemo(() => new Date(), []);
  const todayYmd = toYmd(today);
  const [selectedId, setSelectedId] = useState("");
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  // The API scopes properties to the signed-in owner; the demo store holds every owner's.
  const propertiesQuery = useProperties();
  const range = useMemo(() => monthRange(viewYear, viewMonth), [viewYear, viewMonth]);
  // One call for all the owner's properties; the page filters by the selected one.
  const calendarQuery = useBookingCalendar(range);

  const ownerProps = useMemo(
    () => (propertiesQuery.data ?? []).filter((p) => p.owner_id === currentUser.id),
    [propertiesQuery.data, currentUser.id],
  );
  const bookingsByProperty = useMemo(
    () => byProperty(calendarQuery.data?.bookings ?? []),
    [calendarQuery.data],
  );
  const blocksByProperty = useMemo(
    () => byProperty(calendarQuery.data?.blocks ?? []),
    [calendarQuery.data],
  );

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

  if (propertiesQuery.isError) {
    return <QueryErrorState onRetry={() => void propertiesQuery.refetch()} />;
  }

  if (propertiesQuery.isPending || calendarQuery.isPending) return <CalendarPageSkeleton />;

  const selectedProp = ownerProps.find((p) => p.id === selectedId) ?? ownerProps[0];
  const bookings = selectedProp ? (bookingsByProperty.get(selectedProp.id) ?? []) : [];
  const blocks = selectedProp ? (blocksByProperty.get(selectedProp.id) ?? []) : [];
  // While the next month loads the grid keeps the previous month's stays (dimmed); its figures
  // would describe the wrong month, so they show "—" until the data arrives (or on error).
  const monthDataReady = !calendarQuery.isPlaceholderData && !calendarQuery.isError;

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(viewYear - 1);
    } else setViewMonth(viewMonth - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(viewYear + 1);
    } else setViewMonth(viewMonth + 1);
  };

  const firstOfMonth = new Date(viewYear, viewMonth, 1);
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const leadingBlanks = (firstOfMonth.getDay() + 6) % 7;

  const cells: (number | null)[] = [];
  for (let i = 0; i < leadingBlanks; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const stats = monthStats(bookings, viewYear, viewMonth);
  // Stays of one property share a currency (RON in the demo and the seed).
  const summaryCurrency = bookings[0]?.currency ?? "RON";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("calendar.title")}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">{t("calendar.subtitle")}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[30%_1fr]">
        {/* LEFT: Property selector */}
        <div className="space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
            {t("calendar.yourProperties")}
          </h2>
          {ownerProps.length === 0 ? (
            <EmptyState title={t("calendar.noneShort")} description={t("calendar.noneDesc")} />
          ) : (
            <div className="space-y-2">
              {ownerProps.map((p) => (
                <PropertyMiniCard
                  key={p.id}
                  property={p}
                  occupancy={
                    monthDataReady
                      ? occupancyPct(bookingsByProperty.get(p.id) ?? [], viewYear, viewMonth)
                      : null
                  }
                  selected={p.id === selectedProp?.id}
                  onClick={() => setSelectedId(p.id)}
                />
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: Calendar */}
        <div className="space-y-4">
          {selectedProp ? (
            <>
              <Card>
                <CardContent className="p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-semibold text-foreground">
                        {selectedProp.name}
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {monthNames[viewMonth]} {viewYear}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={prevMonth}
                        aria-label={t("common.previous")}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={nextMonth}
                        aria-label={t("common.next")}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {calendarQuery.isError ? (
                    // Inline, so the month arrows stay usable when one month fails to load.
                    <QueryErrorState onRetry={() => void calendarQuery.refetch()} />
                  ) : (
                    <>
                      <div className="grid grid-cols-7 gap-1 text-xs font-medium text-muted-foreground">
                        {dayNames.map((d) => (
                          <div key={d} className="text-center py-1">
                            {d}
                          </div>
                        ))}
                      </div>

                      <div
                        className={cn(
                          "grid grid-cols-7 gap-1 transition-opacity",
                          calendarQuery.isPlaceholderData && "opacity-60",
                        )}
                      >
                        {cells.map((day, idx) => {
                          if (day === null) return <div key={idx} className="aspect-square" />;
                          const ds = toYmd(new Date(viewYear, viewMonth, day));
                          const booking = bookingOnDay(bookings, ds);
                          const block = booking ? undefined : blockOnDay(blocks, ds);
                          const isToday = ds === todayYmd;

                          const baseCell = cn(
                            "aspect-square rounded-md text-xs flex flex-col items-center justify-center p-1 transition relative overflow-hidden",
                            booking &&
                              "bg-indigo-600 text-white cursor-pointer hover:bg-indigo-700",
                            !booking && !block && "bg-background border border-border",
                            block && "bg-muted text-muted-foreground bg-stripes",
                            isToday && "ring-2 ring-indigo-500 ring-inset",
                          );

                          const cellInner = (
                            <>
                              <span className="font-semibold">{day}</span>
                              {booking && (
                                <span className="text-[10px] leading-tight truncate w-full text-center px-0.5">
                                  {guestShort(booking.guest_name)}
                                </span>
                              )}
                            </>
                          );

                          if (booking) {
                            return (
                              <Popover key={idx}>
                                <PopoverTrigger asChild>
                                  <button type="button" className={baseCell}>
                                    {cellInner}
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent className="w-64 pointer-events-auto" align="start">
                                  <BookingDetails booking={booking} />
                                </PopoverContent>
                              </Popover>
                            );
                          }

                          return (
                            <div
                              key={idx}
                              className={baseCell}
                              title={block && blockTitle(block, t)}
                            >
                              {cellInner}
                            </div>
                          );
                        })}
                      </div>

                      {/* Legend */}
                      <div className="flex flex-wrap gap-4 text-xs pt-2 border-t border-border">
                        <LegendItem
                          swatch={<span className="inline-block w-4 h-4 rounded bg-indigo-600" />}
                          label={t("calendar.legend.booked")}
                        />
                        <LegendItem
                          swatch={
                            <span className="inline-block w-4 h-4 rounded bg-background border border-border" />
                          }
                          label={t("calendar.legend.available")}
                        />
                        <LegendItem
                          swatch={
                            <span className="inline-block w-4 h-4 rounded bg-muted bg-stripes" />
                          }
                          label={t("calendar.legend.blocked")}
                        />
                        <LegendItem
                          swatch={
                            <span className="inline-block w-4 h-4 rounded border-2 border-indigo-500" />
                          }
                          label={t("calendar.legend.today")}
                        />
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <h3 className="text-sm font-semibold text-foreground mb-3">
                    {t("calendar.summary")}
                  </h3>
                  <div className="grid grid-cols-3 gap-4">
                    <Stat
                      label={t("calendar.occupiedDays")}
                      value={monthDataReady ? String(stats.bookedDays) : "—"}
                    />
                    <Stat
                      label={t("calendar.availableDays")}
                      value={monthDataReady ? String(stats.availableDays) : "—"}
                    />
                    <Stat
                      label={t("calendar.estimatedRevenue")}
                      value={
                        monthDataReady ? formatAmount(stats.estimatedRevenue, summaryCurrency) : "—"
                      }
                      accent
                    />
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <EmptyState
              title={t("calendar.selectProperty")}
              description={t("calendar.selectPropertyDesc")}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function blockTitle(block: CalendarBlock, t: TFunction): string {
  return block.reason
    ? t("calendar.blockedReason", { reason: block.reason })
    : t("calendar.blocked");
}

function BookingDetails({ booking }: { booking: Booking }) {
  const { t, i18n } = useTranslation();
  const rows: Array<[string, string, string?]> = [
    [t("calendar.popover.checkIn"), formatDate(booking.check_in, i18n.language), "tabular-nums"],
    [t("calendar.popover.checkOut"), formatDate(booking.check_out, i18n.language), "tabular-nums"],
    [
      t("calendar.popover.total"),
      formatAmount(booking.total_amount, booking.currency),
      "font-medium",
    ],
    [t("calendar.popover.source"), booking.source ?? t("calendar.noSource")],
  ];
  return (
    <div className="space-y-2">
      <div className="font-semibold text-sm">{booking.guest_name}</div>
      <div className="text-xs space-y-1 text-muted-foreground">
        {rows.map(([label, value, className]) => (
          <div key={label} className="flex justify-between">
            <span>{label}:</span>
            <span className={cn("text-foreground", className)}>{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function PropertyMiniCard({
  property,
  occupancy,
  selected,
  onClick,
}: {
  property: Property;
  /** `null` while the visible month is not loaded. */
  occupancy: number | null;
  selected: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full text-left rounded-lg border-2 transition overflow-hidden bg-card hover:border-indigo-300",
        selected ? "border-indigo-600" : "border-border",
      )}
    >
      <div className="flex gap-3 p-2">
        <img
          src={property.thumbnail_url}
          alt={property.name}
          className="h-16 w-20 rounded object-cover flex-shrink-0"
          loading="lazy"
        />
        <div className="flex-1 min-w-0 py-1">
          <div className="font-medium text-sm text-foreground truncate">{property.name}</div>
          <div className="text-xs text-muted-foreground truncate">{property.city}</div>
          <div className="text-xs text-indigo-600 dark:text-indigo-300 font-semibold mt-1">
            {occupancy === null ? "—" : t("calendar.occupancyShort", { value: occupancy })}
          </div>
        </div>
      </div>
    </button>
  );
}

function LegendItem({ swatch, label }: { swatch: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-2">
      {swatch}
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={cn(
          "text-xl font-semibold tabular-nums mt-1",
          accent ? "text-emerald-600" : "text-foreground",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function CalendarPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[30%_1fr]">
        <div className="space-y-3">
          <Skeleton className="h-3 w-32" />
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="rounded-lg border-2 border-border bg-card p-2">
                <div className="flex gap-3">
                  <Skeleton className="h-16 w-20 rounded" />
                  <div className="flex-1 min-w-0 py-1 space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <Card>
            <CardContent className="p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-4 w-32" />
                </div>
                <div className="flex gap-1">
                  <Skeleton className="h-9 w-9" />
                  <Skeleton className="h-9 w-9" />
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: 7 }).map((_, i) => (
                  <Skeleton key={i} className="h-5 mx-auto w-8" />
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: 35 }).map((_, i) => (
                  <Skeleton key={i} className="aspect-square rounded-md" />
                ))}
              </div>

              <div className="flex flex-wrap gap-4 pt-2 border-t border-border">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Skeleton className="h-4 w-4 rounded" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 space-y-3">
              <Skeleton className="h-4 w-40" />
              <div className="grid grid-cols-3 gap-4">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-6 w-24" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

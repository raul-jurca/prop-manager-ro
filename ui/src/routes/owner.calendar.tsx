import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { useAuth } from "@/lib/auth-context";
import { properties, type Property } from "@/data/mockData";

export const Route = createFileRoute("/owner/calendar")({
  component: OwnerCalendarPage,
});

type BookingSource = "Airbnb" | "Booking";
interface Booking {
  guest: string;
  guestShort: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string; // exclusive
  amount: number;
  source: BookingSource;
}

interface Blocked {
  start: string;
  end: string; // exclusive
}

interface PropertyCalendar {
  bookings: Booking[];
  blocked: Blocked[];
  occupancy: number;
}

const ronFormatter = new Intl.NumberFormat("ro-RO");

// Current month reference
const TODAY = new Date();
const CUR_Y = TODAY.getFullYear();
const CUR_M = TODAY.getMonth();

const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

const PROPERTY_CALENDARS: Record<string, PropertyCalendar> = {
  "prop-1": {
    occupancy: 86,
    bookings: [
      {
        guest: "Familia Popescu",
        guestShort: "Familia Pop.",
        checkIn: ymd(CUR_Y, CUR_M, 2),
        checkOut: ymd(CUR_Y, CUR_M, 6),
        amount: 1840,
        source: "Airbnb",
      },
      {
        guest: "Mihai Ionescu",
        guestShort: "M. Ionescu",
        checkIn: ymd(CUR_Y, CUR_M, 8),
        checkOut: ymd(CUR_Y, CUR_M, 12),
        amount: 2100,
        source: "Booking",
      },
      {
        guest: "Familia Radu",
        guestShort: "Familia Rad.",
        checkIn: ymd(CUR_Y, CUR_M, 14),
        checkOut: ymd(CUR_Y, CUR_M, 21),
        amount: 3520,
        source: "Airbnb",
      },
      {
        guest: "Andreea Marin",
        guestShort: "A. Marin",
        checkIn: ymd(CUR_Y, CUR_M, 23),
        checkOut: ymd(CUR_Y, CUR_M, 28),
        amount: 2340,
        source: "Booking",
      },
    ],
    blocked: [{ start: ymd(CUR_Y, CUR_M, 12), end: ymd(CUR_Y, CUR_M, 14) }],
  },
  "prop-2": {
    occupancy: 72,
    bookings: [
      {
        guest: "Familia Stoica",
        guestShort: "Familia Sto.",
        checkIn: ymd(CUR_Y, CUR_M, 1),
        checkOut: ymd(CUR_Y, CUR_M, 5),
        amount: 1320,
        source: "Booking",
      },
      {
        guest: "George Vlad",
        guestShort: "G. Vlad",
        checkIn: ymd(CUR_Y, CUR_M, 10),
        checkOut: ymd(CUR_Y, CUR_M, 17),
        amount: 2240,
        source: "Airbnb",
      },
      {
        guest: "Familia Munteanu",
        guestShort: "Familia Mun.",
        checkIn: ymd(CUR_Y, CUR_M, 20),
        checkOut: ymd(CUR_Y, CUR_M, 26),
        amount: 1980,
        source: "Airbnb",
      },
    ],
    blocked: [{ start: ymd(CUR_Y, CUR_M, 17), end: ymd(CUR_Y, CUR_M, 20) }],
  },
  "prop-3": {
    occupancy: 54,
    bookings: [
      {
        guest: "Ana Dobre",
        guestShort: "A. Dobre",
        checkIn: ymd(CUR_Y, CUR_M, 4),
        checkOut: ymd(CUR_Y, CUR_M, 9),
        amount: 980,
        source: "Airbnb",
      },
      {
        guest: "Robert Pană",
        guestShort: "R. Pană",
        checkIn: ymd(CUR_Y, CUR_M, 15),
        checkOut: ymd(CUR_Y, CUR_M, 22),
        amount: 1420,
        source: "Booking",
      },
    ],
    blocked: [],
  },
};

function inRange(dateStr: string, start: string, end: string) {
  return dateStr >= start && dateStr < end;
}

function OwnerCalendarPage() {
  const { t, i18n } = useTranslation();
  const { currentUser, role } = useAuth();
  const navigate = useNavigate();

  const monthNames = i18n.t("calendar.months", { returnObjects: true }) as string[];
  const dayNames = i18n.t("calendar.days", { returnObjects: true }) as string[];

  const ownerProps = useMemo(
    () => properties.filter((p) => p.owner_id === currentUser.id),
    [currentUser.id],
  );

  const [selectedId, setSelectedId] = useState<string>(ownerProps[0]?.id ?? "");
  const [viewYear, setViewYear] = useState(CUR_Y);
  const [viewMonth, setViewMonth] = useState(CUR_M);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const tm = window.setTimeout(() => setIsLoading(false), 250);
    return () => window.clearTimeout(tm);
  }, []);

  if (isLoading) return <CalendarPageSkeleton />;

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

  const selectedProp = ownerProps.find((p) => p.id === selectedId) ?? ownerProps[0];
  const calData = selectedProp ? PROPERTY_CALENDARS[selectedProp.id] : undefined;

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
  const jsDay = firstOfMonth.getDay();
  const leadingBlanks = (jsDay + 6) % 7;

  const cells: (number | null)[] = [];
  for (let i = 0; i < leadingBlanks; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  let booked = 0;
  let revenue = 0;
  if (calData) {
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = ymd(viewYear, viewMonth, d);
      for (const b of calData.bookings) {
        if (inRange(ds, b.checkIn, b.checkOut)) {
          booked++;
          const nights =
            (new Date(b.checkOut).getTime() - new Date(b.checkIn).getTime()) / 86400000;
          revenue += b.amount / nights;
          break;
        }
      }
    }
  }
  const available = daysInMonth - booked;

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
                  occupancy={PROPERTY_CALENDARS[p.id]?.occupancy ?? 0}
                  selected={p.id === selectedProp?.id}
                  onClick={() => setSelectedId(p.id)}
                />
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: Calendar */}
        <div className="space-y-4">
          {selectedProp && calData ? (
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

                  <div className="grid grid-cols-7 gap-1 text-xs font-medium text-muted-foreground">
                    {dayNames.map((d) => (
                      <div key={d} className="text-center py-1">
                        {d}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {cells.map((day, idx) => {
                      if (day === null) return <div key={idx} className="aspect-square" />;
                      const ds = ymd(viewYear, viewMonth, day);
                      const booking = calData.bookings.find((b) =>
                        inRange(ds, b.checkIn, b.checkOut),
                      );
                      const isBlocked = calData.blocked.some((b) => inRange(ds, b.start, b.end));
                      const isToday =
                        day === TODAY.getDate() && viewMonth === CUR_M && viewYear === CUR_Y;

                      const baseCell = cn(
                        "aspect-square rounded-md text-xs flex flex-col items-center justify-center p-1 transition relative overflow-hidden",
                        booking && "bg-indigo-600 text-white cursor-pointer hover:bg-indigo-700",
                        !booking && !isBlocked && "bg-background border border-border",
                        isBlocked && "bg-muted text-muted-foreground bg-stripes",
                        isToday && "ring-2 ring-indigo-500 ring-inset",
                      );

                      const cellInner = (
                        <>
                          <span className="font-semibold">{day}</span>
                          {booking && (
                            <span className="text-[10px] leading-tight truncate w-full text-center px-0.5">
                              {booking.guestShort}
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
                              <div className="space-y-2">
                                <div className="font-semibold text-sm">{booking.guest}</div>
                                <div className="text-xs space-y-1 text-muted-foreground">
                                  <div className="flex justify-between">
                                    <span>{t("calendar.popover.checkIn")}:</span>
                                    <span className="text-foreground tabular-nums">
                                      {booking.checkIn}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>{t("calendar.popover.checkOut")}:</span>
                                    <span className="text-foreground tabular-nums">
                                      {booking.checkOut}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>{t("calendar.popover.total")}:</span>
                                    <span className="text-foreground font-medium">
                                      {ronFormatter.format(booking.amount)} RON
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>{t("calendar.popover.source")}:</span>
                                    <span className="text-foreground">{booking.source}</span>
                                  </div>
                                </div>
                              </div>
                            </PopoverContent>
                          </Popover>
                        );
                      }

                      return (
                        <div key={idx} className={baseCell}>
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
                      swatch={<span className="inline-block w-4 h-4 rounded bg-muted bg-stripes" />}
                      label={t("calendar.legend.blocked")}
                    />
                    <LegendItem
                      swatch={
                        <span className="inline-block w-4 h-4 rounded border-2 border-indigo-500" />
                      }
                      label={t("calendar.legend.today")}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <h3 className="text-sm font-semibold text-foreground mb-3">
                    {t("calendar.summary")}
                  </h3>
                  <div className="grid grid-cols-3 gap-4">
                    <Stat label={t("calendar.occupiedDays")} value={String(booked)} />
                    <Stat label={t("calendar.availableDays")} value={String(available)} />
                    <Stat
                      label={t("calendar.estimatedRevenue")}
                      value={`${ronFormatter.format(Math.round(revenue))} RON`}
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

function PropertyMiniCard({
  property,
  occupancy,
  selected,
  onClick,
}: {
  property: Property;
  occupancy: number;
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
            {t("calendar.occupancyShort", { value: occupancy })}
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

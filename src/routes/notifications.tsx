import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  CheckCircle2,
  Undo2,
  Home,
  AlertTriangle,
  CalendarDays,
  MessageSquare,
  MoreHorizontal,
  Bell,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/notifications")({
  component: NotificationsPage,
});

type NotifType = "approval" | "return" | "listing" | "system" | "booking" | "message";

interface Notif {
  id: string;
  type: NotifType;
  title: string;
  description: string;
  timeAgo: string;
  read: boolean;
  href?: string;
}

const TYPE_META: Record<
  NotifType,
  { label: string; icon: typeof CheckCircle2; iconBg: string; iconColor: string }
> = {
  approval: {
    label: "Aprobare",
    icon: CheckCircle2,
    iconBg: "bg-green-100",
    iconColor: "text-green-600",
  },
  return: {
    label: "Returnare",
    icon: Undo2,
    iconBg: "bg-orange-100",
    iconColor: "text-orange-600",
  },
  listing: {
    label: "Listing",
    icon: Home,
    iconBg: "bg-blue-100",
    iconColor: "text-blue-600",
  },
  system: {
    label: "Sistem",
    icon: AlertTriangle,
    iconBg: "bg-red-100",
    iconColor: "text-red-600",
  },
  booking: {
    label: "Rezervare",
    icon: CalendarDays,
    iconBg: "bg-teal-100",
    iconColor: "text-teal-600",
  },
  message: {
    label: "Mesaj",
    icon: MessageSquare,
    iconBg: "bg-purple-100",
    iconColor: "text-purple-600",
  },
};

const INITIAL: Notif[] = [
  {
    id: "1",
    type: "approval",
    title: "Listing aprobat",
    description: "Listing-ul tău Vila Oana a fost aprobat de manager.",
    timeAgo: "acum 5 min",
    read: false,
    href: "/owner/listings/list-1/preview",
  },
  {
    id: "2",
    type: "return",
    title: "Listing returnat pentru corecții",
    description: "Casa Sibiu a fost returnată. Motiv: poze prea întunecate.",
    timeAgo: "acum 30 min",
    read: false,
    href: "/listings/list-4/edit",
  },
  {
    id: "3",
    type: "listing",
    title: "Listing live pe Airbnb",
    description: "Listing-ul Vila Oana este acum LIVE pe Airbnb.",
    timeAgo: "acum 1 oră",
    read: false,
    href: "/manager/ota",
  },
  {
    id: "4",
    type: "system",
    title: "Eroare sincronizare OTA",
    description: "Eroare sincronizare Booking.com pentru 2 listing-uri.",
    timeAgo: "acum 2 ore",
    read: false,
    href: "/manager/ota",
  },
  {
    id: "5",
    type: "booking",
    title: "Rezervare nouă",
    description: "Rezervare nouă: 15-18 Iulie · Familie Pop · Vila Oana.",
    timeAgo: "acum 3 ore",
    read: false,
    href: "/owner/calendar",
  },
  {
    id: "6",
    type: "message",
    title: "Mesaj nou",
    description: "Mesaj nou de la Ion Popescu (Agent).",
    timeAgo: "acum 4 ore",
    read: false,
    href: "/owner/messages",
  },
  {
    id: "7",
    type: "listing",
    title: "Listing publicat pe Booking",
    description: "Apartament Centrul Vechi este acum LIVE pe Booking.com.",
    timeAgo: "ieri",
    read: true,
    href: "/manager/ota",
  },
  {
    id: "8",
    type: "approval",
    title: "Checklist complet",
    description: "Listing-ul Studio Herăstrău are checklist 100%.",
    timeAgo: "ieri",
    read: true,
    href: "/checklist",
  },
  {
    id: "9",
    type: "message",
    title: "Comentariu nou",
    description: "Manager Cristian a comentat la Studio Herăstrău.",
    timeAgo: "acum 2 zile",
    read: true,
    href: "/owner/messages",
  },
  {
    id: "10",
    type: "system",
    title: "Backup săptămânal",
    description: "Backup săptămânal finalizat cu succes.",
    timeAgo: "acum 3 zile",
    read: true,
  },
];

const MORE_POOL: Omit<Notif, "id">[] = [
  { type: "booking", title: "Rezervare confirmată", description: "Rezervare 22-25 Iulie · Andrei Munteanu.", timeAgo: "acum 4 zile", read: true, href: "/owner/calendar" },
  { type: "listing", title: "Preț actualizat", description: "Prețul pentru Vila Oana a fost actualizat pe Airbnb.", timeAgo: "acum 5 zile", read: true, href: "/manager/ota" },
  { type: "approval", title: "Listing aprobat", description: "Pachet sezon iarnă a fost aprobat.", timeAgo: "acum 6 zile", read: true, href: "/aprobari" },
  { type: "return", title: "Corecții solicitate", description: "Lipsește descrierea pentru parcare.", timeAgo: "acum 1 săptămână", read: true },
  { type: "message", title: "Mesaj nou", description: "Maria Ionescu a trimis un mesaj.", timeAgo: "acum 1 săptămână", read: true, href: "/owner/messages" },
  { type: "system", title: "Mentenanță programată", description: "Mentenanță programată duminică între 02:00-04:00.", timeAgo: "acum 1 săptămână", read: true },
  { type: "booking", title: "Anulare rezervare", description: "Rezervarea pentru 5-7 Iunie a fost anulată.", timeAgo: "acum 2 săptămâni", read: true, href: "/owner/calendar" },
  { type: "listing", title: "Listing nou atribuit", description: "Apartament Cluj ți-a fost atribuit.", timeAgo: "acum 2 săptămâni", read: true, href: "/agent/properties" },
  { type: "approval", title: "Listing aprobat", description: "Casă Brașov aprobată pentru publicare.", timeAgo: "acum 3 săptămâni", read: true },
  { type: "system", title: "Plan reînnoit", description: "Abonamentul Pro a fost reînnoit automat.", timeAgo: "acum o lună", read: true },
];

const READ_FILTERS = [
  { id: "all", label: "Toate" },
  { id: "unread", label: "Necitite" },
  { id: "read", label: "Citite" },
] as const;

const TYPE_FILTERS: { id: "all" | NotifType; label: string }[] = [
  { id: "all", label: "Toate" },
  { id: "approval", label: "Aprobare" },
  { id: "listing", label: "Listing" },
  { id: "system", label: "Sistem" },
  { id: "return", label: "OTA" },
  { id: "message", label: "Mesaje" },
];

function NotificationsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Notif[]>(INITIAL);
  const [readFilter, setReadFilter] =
    useState<(typeof READ_FILTERS)[number]["id"]>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | NotifType>("all");
  const [nextMoreId, setNextMoreId] = useState(0);

  const filtered = useMemo(() => {
    return items.filter((n) => {
      if (readFilter === "unread" && n.read) return false;
      if (readFilter === "read" && !n.read) return false;
      if (typeFilter !== "all" && n.type !== typeFilter) return false;
      return true;
    });
  }, [items, readFilter, typeFilter]);

  const unreadCount = items.filter((n) => !n.read).length;

  const markAllRead = () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    toast.success("Toate notificările au fost marcate ca citite");
  };

  const deleteAllRead = () => {
    setItems((prev) => prev.filter((n) => !n.read));
    toast.success("Notificările citite au fost șterse");
  };

  const markOne = (id: string) => {
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
    );
  };

  const deleteOne = (id: string) => {
    setItems((prev) => prev.filter((n) => n.id !== id));
  };

  const loadMore = () => {
    const start = nextMoreId;
    const slice = MORE_POOL.slice(start, start + 10);
    if (slice.length === 0) {
      toast.info("Nu mai sunt notificări de încărcat");
      return;
    }
    const newOnes: Notif[] = slice.map((n, i) => ({
      ...n,
      id: `more-${start + i}`,
    }));
    setItems((prev) => [...prev, ...newOnes]);
    setNextMoreId(start + slice.length);
  };

  const handleClick = (n: Notif) => {
    markOne(n.id);
    if (n.href) {
      navigate({ to: n.href });
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
            <Bell className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Notificări</h1>
            <p className="text-sm text-muted-foreground">
              {unreadCount > 0
                ? `${unreadCount} necitite din ${items.length}`
                : `${items.length} notificări`}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={markAllRead}
            disabled={unreadCount === 0}
          >
            Marchează toate ca citite
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={deleteAllRead}
            disabled={items.every((n) => !n.read)}
          >
            Șterge toate citite
          </Button>
        </div>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {READ_FILTERS.map((f) => (
            <Button
              key={f.id}
              size="sm"
              variant={readFilter === f.id ? "default" : "outline"}
              onClick={() => setReadFilter(f.id)}
            >
              {f.label}
              {f.id === "unread" && unreadCount > 0 && (
                <span className="ml-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-semibold text-white">
                  {unreadCount}
                </span>
              )}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 pt-2 border-t">
          <span className="text-xs text-muted-foreground self-center mr-1">
            Tip:
          </span>
          {TYPE_FILTERS.map((f) => (
            <Button
              key={f.id}
              size="sm"
              variant={typeFilter === f.id ? "secondary" : "ghost"}
              onClick={() => setTypeFilter(f.id)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </Card>

      <div className="space-y-2">
        {filtered.length === 0 ? (
          <Card className="p-12 text-center">
            <Bell className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
            <p className="text-sm text-muted-foreground">
              Nu există notificări pentru filtrele selectate.
            </p>
          </Card>
        ) : (
          filtered.map((n) => {
            const meta = TYPE_META[n.type];
            const Icon = meta.icon;
            return (
              <Card
                key={n.id}
                className={cn(
                  "p-4 transition-colors hover:bg-muted/40 cursor-pointer",
                  !n.read && "bg-blue-50/50 border-blue-200",
                )}
                onClick={() => handleClick(n)}
              >
                <div className="flex items-start gap-4">
                  <div
                    className={cn(
                      "h-10 w-10 rounded-full flex items-center justify-center shrink-0",
                      meta.iconBg,
                    )}
                  >
                    <Icon className={cn("h-5 w-5", meta.iconColor)} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3
                        className={cn(
                          "text-sm text-foreground",
                          !n.read ? "font-semibold" : "font-medium",
                        )}
                      >
                        {n.title}
                      </h3>
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground border rounded px-1.5 py-0.5">
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-0.5 leading-snug">
                      {n.description}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1.5">
                      {n.timeAgo}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!n.read && (
                      <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                        <DropdownMenuItem
                          onClick={(e) => {
                            e.stopPropagation();
                            markOne(n.id);
                          }}
                          disabled={n.read}
                        >
                          Marchează citit
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteOne(n.id);
                          }}
                          className="text-red-600 dark:text-red-300 focus:text-red-600"
                        >
                          Șterge
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>

      {filtered.length > 0 && (
        <div className="flex justify-center pt-2">
          <Button variant="outline" onClick={loadMore}>
            Încarcă mai multe
          </Button>
        </div>
      )}
    </div>
  );
}

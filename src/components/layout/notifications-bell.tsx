import { useMemo, useState } from "react";
import { Bell } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useRole } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/roles";

type NotifType = "warning" | "success" | "info" | "danger";

interface Notification {
  id: string;
  type: NotifType;
  message: string;
  timeAgo: string;
  read: boolean;
}

const DOT: Record<NotifType, string> = {
  warning: "bg-orange-500",
  success: "bg-green-500",
  info: "bg-blue-500",
  danger: "bg-red-500",
};

const NOTIFICATIONS_BY_ROLE: Record<Role, Notification[]> = {
  AGENT: [
    { id: "n1", type: "warning", message: "Listing-ul tău a fost returnat de manager. Motiv: Lipsesc poze.", timeAgo: "acum 5 min", read: false },
    { id: "n2", type: "info", message: "Manager Cristian a comentat la listing-ul Studio Herăstrău.", timeAgo: "acum 1 oră", read: false },
    { id: "n3", type: "success", message: "Listing-ul Vila Oana a fost aprobat.", timeAgo: "acum 3 ore", read: false },
    { id: "n4", type: "info", message: "Ți s-a atribuit un nou listing: Apartament Centrul Vechi.", timeAgo: "ieri", read: true },
    { id: "n5", type: "warning", message: "Checklist incomplet pentru Casă Sibiu (60%).", timeAgo: "acum 2 zile", read: true },
  ],
  OWNER: [
    { id: "n1", type: "success", message: "Proprietatea ta a fost publicată pe Airbnb și Booking.com!", timeAgo: "acum 10 min", read: false },
    { id: "n2", type: "success", message: "Rezervare nouă pentru Vila Oana — 3 nopți.", timeAgo: "acum 2 ore", read: false },
    { id: "n3", type: "info", message: "Raport venituri lunar disponibil.", timeAgo: "acum 5 ore", read: false },
    { id: "n4", type: "warning", message: "Calendar dezsincronizat pentru Apartament Lipscani.", timeAgo: "ieri", read: true },
    { id: "n5", type: "info", message: "Agentul Maria a actualizat descrierea pentru Studio Herăstrău.", timeAgo: "acum 3 zile", read: true },
  ],
  PUBLISHING_MANAGER: [
    { id: "n1", type: "warning", message: "3 listing-uri noi așteaptă aprobarea ta.", timeAgo: "acum 15 min", read: false },
    { id: "n2", type: "info", message: "Agent Ion Popescu a trimis Vila Oana spre aprobare.", timeAgo: "acum 1 oră", read: false },
    { id: "n3", type: "danger", message: "Eroare sincronizare cu Booking.com.", timeAgo: "acum 4 ore", read: false },
    { id: "n4", type: "success", message: "5 listing-uri au fost publicate cu succes.", timeAgo: "ieri", read: true },
    { id: "n5", type: "info", message: "Raport săptămânal de aprobări disponibil.", timeAgo: "acum 2 zile", read: true },
  ],
  ORG_ADMIN: [
    { id: "n1", type: "info", message: "Organizație nouă înregistrată: Mountain Stays SRL.", timeAgo: "acum 30 min", read: false },
    { id: "n2", type: "warning", message: "Plan Enterprise expiră în 7 zile pentru Sunset Apartments.", timeAgo: "acum 2 ore", read: false },
    { id: "n3", type: "danger", message: "Tentativă de autentificare eșuată de 5 ori pentru radu@dev.ro.", timeAgo: "acum 5 ore", read: false },
    { id: "n4", type: "success", message: "Backup săptămânal finalizat cu succes.", timeAgo: "ieri", read: true },
    { id: "n5", type: "info", message: "Audit log lunar generat.", timeAgo: "acum 3 zile", read: true },
  ],
  DEVELOPER: [
    { id: "n1", type: "danger", message: "Latență ridicată detectată pe API /listings.", timeAgo: "acum 20 min", read: false },
    { id: "n2", type: "warning", message: "Deprecation warning: endpoint OTA v1 expiră în 30 zile.", timeAgo: "acum 2 ore", read: false },
    { id: "n3", type: "info", message: "Build #1247 a fost deployat în producție.", timeAgo: "acum 6 ore", read: false },
    { id: "n4", type: "success", message: "Testele E2E au trecut (218/218).", timeAgo: "ieri", read: true },
    { id: "n5", type: "info", message: "Raport uptime lunar: 99.98%.", timeAgo: "acum 4 zile", read: true },
  ],
  SYSTEM_ADMINISTRATOR: [
    { id: "n1", type: "danger", message: "Alertă infrastructură: nod DB-2 indisponibil.", timeAgo: "acum 10 min", read: false },
    { id: "n2", type: "warning", message: "Utilizare CPU > 85% pe cluster API.", timeAgo: "acum 1 oră", read: false },
    { id: "n3", type: "info", message: "Backup global finalizat cu succes.", timeAgo: "acum 3 ore", read: true },
  ],
};

export function NotificationsBell() {
  const { role } = useRole();
  const { t } = useTranslation();
  const initial = useMemo(() => NOTIFICATIONS_BY_ROLE[role], [role]);
  const [items, setItems] = useState<Notification[]>(initial);

  // reset when role changes
  const [lastRole, setLastRole] = useState<Role>(role);
  if (lastRole !== role) {
    setLastRole(role);
    setItems(NOTIFICATIONS_BY_ROLE[role]);
  }

  const unreadCount = items.filter((n) => !n.read).length;

  const markAllRead = () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const markOne = (id: string) => {
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
    );
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("nav.notifications")}
          className="relative"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center">
              {unreadCount}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[360px] p-0">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div>
            <div className="font-semibold text-sm text-foreground">
              {t("notifications.title")}
            </div>
            <div className="text-xs text-muted-foreground">
              {unreadCount > 0
                ? t("notifications.unreadCount", { count: unreadCount })
                : t("notifications.allRead")}
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="text-xs h-auto py-1 px-2"
            onClick={markAllRead}
            disabled={unreadCount === 0}
          >
            {t("notifications.markAllRead")}
          </Button>
        </div>

        <div className="max-h-[400px] overflow-y-auto">
          {items.map((n) => (
            <button
              key={n.id}
              onClick={() => markOne(n.id)}
              className={cn(
                "w-full text-left flex items-start gap-3 px-4 py-3 border-b last:border-b-0 hover:bg-muted/50 transition-colors",
                !n.read && "bg-blue-50/40",
              )}
            >
              <span
                className={cn(
                  "mt-1.5 h-2 w-2 rounded-full shrink-0",
                  DOT[n.type],
                )}
              />
              <div className="flex-1 min-w-0">
                <div
                  className={cn(
                    "text-sm leading-snug",
                    n.read
                      ? "text-muted-foreground"
                      : "text-foreground font-medium",
                  )}
                >
                  {n.message}
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  {n.timeAgo}
                </div>
              </div>
              {!n.read && (
                <span className="mt-1.5 h-2 w-2 rounded-full bg-blue-600 shrink-0" />
              )}
            </button>
          ))}
        </div>
        <div className="border-t p-2">
          <Link
            to="/notifications"
            className="block text-center text-sm text-primary hover:underline py-1.5"
          >
            {t("notifications.viewAll")}
          </Link>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

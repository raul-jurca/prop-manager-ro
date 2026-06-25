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

interface NotifSeed {
  id: string;
  type: NotifType;
  timeKey: string;
  read: boolean;
}

interface Notification extends NotifSeed {
  message: string;
  timeAgo: string;
}

const DOT: Record<NotifType, string> = {
  warning: "bg-orange-500",
  success: "bg-green-500",
  info: "bg-blue-500",
  danger: "bg-red-500",
};

const SEEDS_BY_ROLE: Record<Role, NotifSeed[]> = {
  AGENT: [
    { id: "n1", type: "warning", timeKey: "min5", read: false },
    { id: "n2", type: "info", timeKey: "hour1", read: false },
    { id: "n3", type: "success", timeKey: "hour3", read: false },
    { id: "n4", type: "info", timeKey: "yesterday", read: true },
    { id: "n5", type: "warning", timeKey: "day2", read: true },
  ],
  OWNER: [
    { id: "n1", type: "success", timeKey: "min10", read: false },
    { id: "n2", type: "success", timeKey: "hour2", read: false },
    { id: "n3", type: "info", timeKey: "hour5", read: false },
    { id: "n4", type: "warning", timeKey: "yesterday", read: true },
    { id: "n5", type: "info", timeKey: "day3", read: true },
  ],
  PUBLISHING_MANAGER: [
    { id: "n1", type: "warning", timeKey: "min15", read: false },
    { id: "n2", type: "info", timeKey: "hour1", read: false },
    { id: "n3", type: "danger", timeKey: "hour4", read: false },
    { id: "n4", type: "success", timeKey: "yesterday", read: true },
    { id: "n5", type: "info", timeKey: "day2", read: true },
  ],
  ORG_ADMIN: [
    { id: "n1", type: "info", timeKey: "min30", read: false },
    { id: "n2", type: "warning", timeKey: "hour2", read: false },
    { id: "n3", type: "danger", timeKey: "hour5", read: false },
    { id: "n4", type: "success", timeKey: "yesterday", read: true },
    { id: "n5", type: "info", timeKey: "day3", read: true },
  ],
  DEVELOPER: [
    { id: "n1", type: "danger", timeKey: "min20", read: false },
    { id: "n2", type: "warning", timeKey: "hour2", read: false },
    { id: "n3", type: "info", timeKey: "hour6", read: false },
    { id: "n4", type: "success", timeKey: "yesterday", read: true },
    { id: "n5", type: "info", timeKey: "day4", read: true },
  ],
  SYSTEM_ADMINISTRATOR: [
    { id: "n1", type: "danger", timeKey: "min10", read: false },
    { id: "n2", type: "warning", timeKey: "hour1", read: false },
    { id: "n3", type: "info", timeKey: "hour3", read: true },
  ],
};

export function NotificationsBell() {
  const { role } = useRole();
  const { t } = useTranslation();
  const localize = (seeds: NotifSeed[]): Notification[] =>
    seeds.map((s) => ({
      ...s,
      message: t(`notifications.feed.${role}.${s.id}`),
      timeAgo: t(`notifications.time.${s.timeKey}`),
    }));
  const initial = useMemo(() => localize(SEEDS_BY_ROLE[role]), [role, t]);
  const [items, setItems] = useState<Notification[]>(initial);

  // reset when role changes
  const [lastRole, setLastRole] = useState<Role>(role);
  if (lastRole !== role) {
    setLastRole(role);
    setItems(localize(SEEDS_BY_ROLE[role]));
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

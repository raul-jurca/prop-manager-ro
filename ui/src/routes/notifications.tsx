import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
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
  itemKey: string;
  timeKey: string;
  read: boolean;
  href?: string;
}

const TYPE_META: Record<
  NotifType,
  { typeKey: string; icon: typeof CheckCircle2; iconBg: string; iconColor: string }
> = {
  approval: {
    typeKey: "notifications.types.approval",
    icon: CheckCircle2,
    iconBg: "bg-green-100",
    iconColor: "text-green-600",
  },
  return: {
    typeKey: "notifications.types.ota",
    icon: Undo2,
    iconBg: "bg-orange-100",
    iconColor: "text-orange-600",
  },
  listing: {
    typeKey: "notifications.types.listing",
    icon: Home,
    iconBg: "bg-blue-100",
    iconColor: "text-blue-600",
  },
  system: {
    typeKey: "notifications.types.system",
    icon: AlertTriangle,
    iconBg: "bg-red-100",
    iconColor: "text-red-600",
  },
  booking: {
    typeKey: "notifications.types.booking",
    icon: CalendarDays,
    iconBg: "bg-teal-100",
    iconColor: "text-teal-600",
  },
  message: {
    typeKey: "notifications.types.message",
    icon: MessageSquare,
    iconBg: "bg-purple-100",
    iconColor: "text-purple-600",
  },
};

const INITIAL: Notif[] = [
  {
    id: "1",
    type: "approval",
    itemKey: "n1",
    timeKey: "notifications.time.min5",
    read: false,
    href: "/owner/listings/list-1/preview",
  },
  {
    id: "2",
    type: "return",
    itemKey: "n2",
    timeKey: "notifications.time.min30",
    read: false,
    href: "/listings/list-4/edit",
  },
  {
    id: "3",
    type: "listing",
    itemKey: "n3",
    timeKey: "notifications.time.hour1",
    read: false,
    href: "/manager/ota",
  },
  {
    id: "4",
    type: "system",
    itemKey: "n4",
    timeKey: "notifications.time.hour2",
    read: false,
    href: "/manager/ota",
  },
  {
    id: "5",
    type: "booking",
    itemKey: "n5",
    timeKey: "notifications.time.hour3",
    read: false,
    href: "/owner/calendar",
  },
  {
    id: "6",
    type: "message",
    itemKey: "n6",
    timeKey: "notifications.time.hour4",
    read: false,
    href: "/owner/messages",
  },
  {
    id: "7",
    type: "listing",
    itemKey: "n7",
    timeKey: "notifications.time.yesterday",
    read: true,
    href: "/manager/ota",
  },
  {
    id: "8",
    type: "approval",
    itemKey: "n8",
    timeKey: "notifications.time.yesterday",
    read: true,
    href: "/checklist",
  },
  {
    id: "9",
    type: "message",
    itemKey: "n9",
    timeKey: "notifications.time.day2",
    read: true,
    href: "/owner/messages",
  },
  { id: "10", type: "system", itemKey: "n10", timeKey: "notifications.time.day3", read: true },
];

const MORE_POOL: Omit<Notif, "id">[] = [
  {
    type: "booking",
    itemKey: "m1",
    timeKey: "notifications.time.day4",
    read: true,
    href: "/owner/calendar",
  },
  {
    type: "listing",
    itemKey: "m2",
    timeKey: "notificationsPage.time.day5",
    read: true,
    href: "/manager/ota",
  },
  {
    type: "approval",
    itemKey: "m3",
    timeKey: "notificationsPage.time.day6",
    read: true,
    href: "/aprobari",
  },
  { type: "return", itemKey: "m4", timeKey: "notificationsPage.time.week1", read: true },
  {
    type: "message",
    itemKey: "m5",
    timeKey: "notificationsPage.time.week1",
    read: true,
    href: "/owner/messages",
  },
  { type: "system", itemKey: "m6", timeKey: "notificationsPage.time.week1", read: true },
  {
    type: "booking",
    itemKey: "m7",
    timeKey: "notificationsPage.time.week2",
    read: true,
    href: "/owner/calendar",
  },
  {
    type: "listing",
    itemKey: "m8",
    timeKey: "notificationsPage.time.week2",
    read: true,
    href: "/agent/properties",
  },
  { type: "approval", itemKey: "m9", timeKey: "notificationsPage.time.week3", read: true },
  { type: "system", itemKey: "m10", timeKey: "notificationsPage.time.month1", read: true },
];

const READ_FILTERS = [
  { id: "all", labelKey: "notificationsPage.filters.all" },
  { id: "unread", labelKey: "notificationsPage.filters.unread" },
  { id: "read", labelKey: "notificationsPage.filters.read" },
] as const;

const TYPE_FILTERS: { id: "all" | NotifType; labelKey: string }[] = [
  { id: "all", labelKey: "notificationsPage.filters.all" },
  { id: "approval", labelKey: "notifications.types.approval" },
  { id: "listing", labelKey: "notifications.types.listing" },
  { id: "system", labelKey: "notifications.types.system" },
  { id: "return", labelKey: "notifications.types.ota" },
  { id: "message", labelKey: "notifications.types.message" },
];

function NotificationsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [items, setItems] = useState<Notif[]>(INITIAL);
  const [readFilter, setReadFilter] = useState<(typeof READ_FILTERS)[number]["id"]>("all");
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
    toast.success(t("notificationsPage.markedAllRead"));
  };

  const deleteAllRead = () => {
    setItems((prev) => prev.filter((n) => !n.read));
    toast.success(t("notificationsPage.deletedRead"));
  };

  const markOne = (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const deleteOne = (id: string) => {
    setItems((prev) => prev.filter((n) => n.id !== id));
  };

  const loadMore = () => {
    const start = nextMoreId;
    const slice = MORE_POOL.slice(start, start + 10);
    if (slice.length === 0) {
      toast.info(t("notificationsPage.noMore"));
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
            <h1 className="text-2xl font-bold text-foreground">{t("notificationsPage.heading")}</h1>
            <p className="text-sm text-muted-foreground">
              {unreadCount > 0
                ? t("notificationsPage.unreadOfTotal", {
                    unread: unreadCount,
                    total: items.length,
                  })
                : t("notificationsPage.totalCount", { count: items.length })}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={markAllRead} disabled={unreadCount === 0}>
            {t("notificationsPage.markAllRead")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={deleteAllRead}
            disabled={items.every((n) => !n.read)}
          >
            {t("notificationsPage.deleteAllRead")}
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
              {t(f.labelKey)}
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
            {t("notificationsPage.typeLabel")}
          </span>
          {TYPE_FILTERS.map((f) => (
            <Button
              key={f.id}
              size="sm"
              variant={typeFilter === f.id ? "secondary" : "ghost"}
              onClick={() => setTypeFilter(f.id)}
            >
              {t(f.labelKey)}
            </Button>
          ))}
        </div>
      </Card>

      <div className="space-y-2">
        {filtered.length === 0 ? (
          <Card className="p-12 text-center">
            <Bell className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
            <p className="text-sm text-muted-foreground">{t("notificationsPage.emptyFiltered")}</p>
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
                        {t(`notificationsPage.items.${n.itemKey}.title`)}
                      </h3>
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground border rounded px-1.5 py-0.5">
                        {t(meta.typeKey)}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-0.5 leading-snug">
                      {t(`notificationsPage.items.${n.itemKey}.description`)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1.5">{t(n.timeKey)}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!n.read && <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />}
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
                          {t("notificationsPage.actions.markRead")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteOne(n.id);
                          }}
                          className="text-red-600 dark:text-red-300 focus:text-red-600"
                        >
                          {t("notificationsPage.actions.delete")}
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
            {t("notificationsPage.loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}

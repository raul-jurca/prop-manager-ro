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
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/shared/query-error-state";
import {
  useDeleteNotification,
  useDeleteReadNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationsList,
  useNotificationsPreview,
  type NotificationReadFilter,
} from "@/hooks/queries/use-notifications";
import { useRole } from "@/lib/auth-context";
import { apiErrorMessage } from "@/lib/mutation-errors";
import {
  categoryToTypes,
  notificationCategory,
  notificationHref,
  notificationText,
} from "@/lib/notification-display";
import { formatTimeAgo } from "@/lib/time-ago";
import { USE_MOCKS } from "@/lib/use-mocks";
import { cn } from "@/lib/utils";
import type { AppNotification, NotificationCategory } from "@/types/notification.types";

export const Route = createFileRoute("/notifications")({
  component: NotificationsPage,
});

const TYPE_META: Record<
  NotificationCategory,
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

const READ_FILTERS = [
  { id: "all", labelKey: "notificationsPage.filters.all" },
  { id: "unread", labelKey: "notificationsPage.filters.unread" },
  { id: "read", labelKey: "notificationsPage.filters.read" },
] as const satisfies readonly { id: NotificationReadFilter; labelKey: string }[];

// `listing` and `message` exist only in the demo feed: the API has no type for
// them yet (categoryToTypes is empty), so real mode hides those buttons.
const TYPE_FILTERS = (
  [
    { id: "all", labelKey: "notificationsPage.filters.all" },
    { id: "approval", labelKey: "notifications.types.approval" },
    { id: "listing", labelKey: "notifications.types.listing" },
    { id: "system", labelKey: "notifications.types.system" },
    { id: "return", labelKey: "notifications.types.ota" },
    { id: "message", labelKey: "notifications.types.message" },
  ] as const satisfies readonly { id: NotificationCategory | "all"; labelKey: string }[]
).filter((f) => USE_MOCKS || f.id === "all" || categoryToTypes(f.id).length > 0);

function NotificationsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { role } = useRole();
  const [readFilter, setReadFilter] = useState<NotificationReadFilter>("all");
  const [typeFilter, setTypeFilter] = useState<NotificationCategory | "all">("all");

  const list = useNotificationsList({ readFilter, category: typeFilter });
  // Unfiltered counts for the header and the bulk buttons.
  const summary = useNotificationsPreview();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const remove = useDeleteNotification();
  const removeRead = useDeleteReadNotifications();

  // Offset paging over a live feed: a row added / removed between two pages
  // can shift one into the next page twice, so keep the first copy only.
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (list.data?.pages.flatMap((p) => p.data) ?? []).filter(
      (n) => !seen.has(n.id) && Boolean(seen.add(n.id)),
    );
  }, [list.data]);
  const unreadCount = summary.data?.meta.unread ?? 0;
  const total = summary.data?.meta.total ?? 0;
  const readCount = total - unreadCount;
  const onError = (err: unknown) => toast.error(apiErrorMessage(err, t));

  const handleMarkAllRead = () =>
    markAllRead.mutate(undefined, {
      onSuccess: () => toast.success(t("notificationsPage.markedAllRead")),
      onError,
    });

  const handleDeleteAllRead = () =>
    removeRead.mutate(undefined, {
      onSuccess: () => toast.success(t("notificationsPage.deletedRead")),
      onError,
    });

  const isBusy = (id: string) =>
    (markRead.isPending && markRead.variables === id) ||
    (remove.isPending && remove.variables === id);

  const markOne = (n: AppNotification) => {
    if (n.readAt === null && !isBusy(n.id)) markRead.mutate(n.id, { onError });
  };

  const handleClick = (n: AppNotification) => {
    markOne(n);
    const href = notificationHref(n, role);
    if (href) void navigate({ to: href });
  };

  const filtersActive = readFilter !== "all" || typeFilter !== "all";

  let content;
  if (list.isPending) {
    content = Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-20 w-full" />);
  } else if (list.isError && !list.data) {
    content = <QueryErrorState onRetry={() => void list.refetch()} />;
  } else if (items.length === 0) {
    content = (
      <Card className="p-12 text-center">
        <Bell className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
        <p className="text-sm text-muted-foreground">
          {t(filtersActive ? "notificationsPage.emptyFiltered" : "notificationsPage.empty")}
        </p>
      </Card>
    );
  } else {
    content = items.map((n) => {
      const meta = TYPE_META[notificationCategory(n)];
      const Icon = meta.icon;
      const read = n.readAt !== null;
      const { title, body } = notificationText(n, t);
      return (
        <Card
          key={n.id}
          className={cn(
            "p-4 transition-colors hover:bg-muted/40 cursor-pointer",
            !read && "bg-blue-50/50 border-blue-200",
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
                  className={cn("text-sm text-foreground", !read ? "font-semibold" : "font-medium")}
                >
                  {title}
                </h3>
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground border rounded px-1.5 py-0.5">
                  {t(meta.typeKey)}
                </span>
              </div>
              {body && <p className="text-sm text-muted-foreground mt-0.5 leading-snug">{body}</p>}
              <p className="text-xs text-muted-foreground mt-1.5">
                {formatTimeAgo(n.created_at, t)}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!read && <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />}
              <DropdownMenu>
                <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label={t("common.openMenu")}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      markOne(n);
                    }}
                    disabled={read || isBusy(n.id)}
                  >
                    {t("notificationsPage.actions.markRead")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      remove.mutate(n.id, { onError });
                    }}
                    disabled={isBusy(n.id)}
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
    });
  }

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
                ? t("notificationsPage.unreadOfTotal", { unread: unreadCount, total })
                : t("notificationsPage.totalCount", { count: total })}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0 || markAllRead.isPending}
          >
            {t("notificationsPage.markAllRead")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleDeleteAllRead}
            disabled={readCount === 0 || removeRead.isPending}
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

      <div className="space-y-2">{content}</div>

      {list.hasNextPage && (
        <div className="flex justify-center pt-2">
          <Button
            variant="outline"
            onClick={() => void list.fetchNextPage()}
            disabled={list.isFetchingNextPage}
          >
            {t("notificationsPage.loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}

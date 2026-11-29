import { useState } from "react";
import { Bell } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationsPreview,
} from "@/hooks/queries/use-notifications";
import { useRole } from "@/lib/auth-context";
import { apiErrorMessage } from "@/lib/mutation-errors";
import {
  notificationCategory,
  notificationHref,
  notificationText,
} from "@/lib/notification-display";
import { formatTimeAgo } from "@/lib/time-ago";
import { cn } from "@/lib/utils";
import type { AppNotification, NotificationCategory } from "@/types/notification.types";

const DOT: Record<NotificationCategory, string> = {
  approval: "bg-green-500",
  return: "bg-orange-500",
  listing: "bg-blue-500",
  system: "bg-red-500",
  booking: "bg-teal-500",
  message: "bg-purple-500",
};

export function NotificationsBell() {
  const { role } = useRole();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const preview = useNotificationsPreview();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const items = preview.data?.data ?? [];
  const unreadCount = preview.data?.meta.unread ?? 0;
  const onError = (err: unknown) => toast.error(apiErrorMessage(err, t));

  const handleClick = (n: AppNotification) => {
    if (n.readAt === null) markRead.mutate(n.id, { onError });
    const href = notificationHref(n, role);
    if (href) {
      setOpen(false);
      void navigate({ to: href });
    }
  };

  let body;
  if (preview.isPending) {
    body = (
      <p className="px-4 py-6 text-center text-xs text-muted-foreground">{t("common.loading")}</p>
    );
  } else if (preview.isError && !preview.data) {
    body = (
      <div className="px-4 py-6 text-center text-xs text-muted-foreground">
        {t("notifications.loadError")}{" "}
        <button
          type="button"
          className="text-primary hover:underline"
          onClick={() => void preview.refetch()}
        >
          {t("common.retry")}
        </button>
      </div>
    );
  } else if (items.length === 0) {
    body = (
      <p className="px-4 py-6 text-center text-xs text-muted-foreground">
        {t("notifications.empty")}
      </p>
    );
  } else {
    body = items.map((n) => {
      const { title } = notificationText(n, t);
      const read = n.readAt !== null;
      return (
        <button
          key={n.id}
          type="button"
          onClick={() => handleClick(n)}
          className={cn(
            "w-full text-left flex items-start gap-3 px-4 py-3 border-b last:border-b-0 hover:bg-muted/50 transition-colors",
            !read && "bg-blue-50/40",
          )}
        >
          <span
            className={cn("mt-1.5 h-2 w-2 rounded-full shrink-0", DOT[notificationCategory(n)])}
          />
          <div className="flex-1 min-w-0">
            <div
              className={cn(
                "text-sm leading-snug",
                read ? "text-muted-foreground" : "text-foreground font-medium",
              )}
            >
              {title}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {formatTimeAgo(n.created_at, t)}
            </div>
          </div>
          {!read && <span className="mt-1.5 h-2 w-2 rounded-full bg-blue-600 shrink-0" />}
        </button>
      );
    });
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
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
            <div className="font-semibold text-sm text-foreground">{t("notifications.title")}</div>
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
            onClick={() => markAllRead.mutate(undefined, { onError })}
            disabled={unreadCount === 0 || markAllRead.isPending}
          >
            {t("notifications.markAllRead")}
          </Button>
        </div>

        <div className="max-h-[400px] overflow-y-auto">{body}</div>
        <div className="border-t p-2">
          <Link
            to="/notifications"
            onClick={() => setOpen(false)}
            className="block text-center text-sm text-primary hover:underline py-1.5"
          >
            {t("notifications.viewAll")}
          </Link>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

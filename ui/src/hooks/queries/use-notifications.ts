import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notificationsService } from "@/services/notifications.service";
import type { NotificationCategory, NotificationsPage } from "@/types/notification.types";

export const NOTIFICATIONS_PREVIEW_LIMIT = 5;
export const NOTIFICATIONS_PAGE_SIZE = 10;

export type NotificationReadFilter = "all" | "unread" | "read";

export interface NotificationsListFilters {
  readFilter: NotificationReadFilter;
  category: NotificationCategory | "all";
}

export const notificationKeys = {
  all: ["notifications"] as const,
  preview: ["notifications", "preview"] as const,
  list: (filters: NotificationsListFilters) => ["notifications", "list", filters] as const,
};

/** Next page number, or `undefined` once every filtered row is loaded. */
export function nextNotificationsPage(last: NotificationsPage): number | undefined {
  const { page, limit, total } = last.meta;
  return page * limit < total ? page + 1 : undefined;
}

/** The bell: the newest rows plus `meta.unread` / `meta.total` for the whole feed. */
export function useNotificationsPreview() {
  return useQuery({
    queryKey: notificationKeys.preview,
    queryFn: () => notificationsService.list({ page: 1, limit: NOTIFICATIONS_PREVIEW_LIMIT }),
  });
}

/** `/notifications`: filtered rows, `NOTIFICATIONS_PAGE_SIZE` per page ("load more" = `fetchNextPage`). */
export function useNotificationsList(filters: NotificationsListFilters) {
  return useInfiniteQuery({
    queryKey: notificationKeys.list(filters),
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      notificationsService.list({
        page: pageParam,
        limit: NOTIFICATIONS_PAGE_SIZE,
        unread: filters.readFilter === "unread",
        read: filters.readFilter === "read",
        category: filters.category === "all" ? undefined : filters.category,
      }),
    getNextPageParam: nextNotificationsPage,
  });
}

function useNotificationsMutation<TVars, TData>(fn: (vars: TVars) => Promise<TData>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useMarkNotificationRead() {
  return useNotificationsMutation((id: string) => notificationsService.markRead(id));
}

export function useMarkAllNotificationsRead() {
  return useNotificationsMutation(() => notificationsService.markAllRead());
}

export function useDeleteNotification() {
  return useNotificationsMutation((id: string) => notificationsService.remove(id));
}

export function useDeleteReadNotifications() {
  return useNotificationsMutation(() => notificationsService.removeRead());
}

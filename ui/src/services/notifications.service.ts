import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { buildMockNotifications } from "@/data/mock-notifications";
import { categoryToTypes, notificationCategory } from "@/lib/notification-display";
import type {
  AppNotification,
  NotificationsPage,
  NotificationsQuery,
} from "@/types/notification.types";

/** Page size the demo store uses when the query names none. */
export const MOCK_NOTIFICATIONS_PAGE_SIZE = 10;

// One in-memory feed so mark read / delete persist across navigation (demo mode).
let _store: AppNotification[] | null = null;

/** Test hook: forget the demo feed so the next call starts from the seed again. */
export function resetMockNotifications(): void {
  _store = null;
}

function store(): AppNotification[] {
  if (_store === null) _store = buildMockNotifications();
  return _store;
}

function mockList(query: NotificationsQuery): NotificationsPage {
  const page = query.page ?? 1;
  const limit = query.limit ?? MOCK_NOTIFICATIONS_PAGE_SIZE;
  const all = store();
  const filtered = all.filter(
    (n) =>
      (!query.unread || n.readAt === null) &&
      (!query.read || n.readAt !== null) &&
      (!query.category || notificationCategory(n) === query.category),
  );
  return {
    data: filtered.slice((page - 1) * limit, page * limit),
    meta: {
      total: filtered.length,
      page,
      limit,
      unread: all.filter((n) => n.readAt === null).length,
    },
  };
}

function toQueryString(query: NotificationsQuery): string {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.limit) params.set("limit", String(query.limit));
  if (query.unread) params.set("unread", "1");
  if (query.read) params.set("read", "1");
  if (query.category) {
    const types = categoryToTypes(query.category);
    if (types.length > 0) params.set("type", types.join(","));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export const notificationsService = {
  async list(query: NotificationsQuery = {}): Promise<NotificationsPage> {
    if (USE_MOCKS) {
      await delay(200);
      return mockList(query);
    }
    return apiClient.get<NotificationsPage>(`/notifications${toQueryString(query)}`);
  },

  async markRead(id: string): Promise<AppNotification> {
    if (USE_MOCKS) {
      await delay(100);
      const row = store().find((n) => n.id === id);
      if (!row) throw new Error("Notification not found");
      if (row.readAt !== null) return row;
      const now = new Date().toISOString();
      const updated = { ...row, readAt: now, updated_at: now };
      _store = store().map((n) => (n.id === id ? updated : n));
      return updated;
    }
    return apiClient.post<AppNotification>(`/notifications/${encodeURIComponent(id)}/read`, {});
  },

  async markAllRead(): Promise<void> {
    if (USE_MOCKS) {
      await delay(150);
      const now = new Date().toISOString();
      _store = store().map((n) => (n.readAt === null ? { ...n, readAt: now, updated_at: now } : n));
      return;
    }
    return apiClient.post<void>("/notifications/read-all", {});
  },

  async remove(id: string): Promise<void> {
    if (USE_MOCKS) {
      await delay(100);
      _store = store().filter((n) => n.id !== id);
      return;
    }
    return apiClient.delete<void>(`/notifications/${encodeURIComponent(id)}`);
  },

  async removeRead(): Promise<void> {
    if (USE_MOCKS) {
      await delay(150);
      _store = store().filter((n) => n.readAt === null);
      return;
    }
    return apiClient.delete<void>("/notifications/read");
  },
};

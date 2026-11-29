// Notifications — the wire shape of `/api/notifications` (raw Prisma rows, see api/CLAUDE.md §3).

export type NotificationType =
  | "LISTING_RETURNED"
  | "LISTING_APPROVED"
  | "LISTING_PUBLISHED"
  | "USER_INVITED"
  | "USER_REMOVED"
  | "SESSION_TERMINATED"
  | "ORG_LIMIT_REACHED"
  | "GENERIC";

/** UI grouping of notifications (page filters, icons). `listing`, `booking`, `message` occur only in demo rows. */
export type NotificationCategory =
  "approval" | "return" | "listing" | "system" | "booking" | "message";

/**
 * One `Notification` row. `payload` is free-form JSON: the API sends
 * `{ listingId, status }` (listing events) or `{ kind: "security" }`; demo rows
 * carry `{ i18nKeys: true, href, category }` (`title` / `body` are i18n keys then).
 * Read it through `src/lib/notification-display.ts`.
 */
export interface AppNotification {
  id: string;
  organization_id: string | null;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  payload: unknown;
  readAt: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationsQuery {
  page?: number;
  limit?: number;
  /** Only unread rows (`unread=1`). Mutually exclusive with `read`. */
  unread?: boolean;
  /** Only read rows (`read=1`). */
  read?: boolean;
  /** UI category; the real service sends it as `type=` (`categoryToTypes`). */
  category?: NotificationCategory;
}

export interface NotificationsPage {
  data: AppNotification[];
  /** `total` counts the filtered rows; `unread` is the caller's unread count regardless of filters. */
  meta: { total: number; page: number; limit: number; unread: number };
}

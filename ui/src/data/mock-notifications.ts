// Demo notifications feed (mock mode): one shared list for the bell and /notifications.
import type {
  AppNotification,
  NotificationCategory,
  NotificationType,
} from "@/types/notification.types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

interface Seed {
  key: string; // notificationsPage.items.{key}
  category: NotificationCategory;
  ago: number; // ms before "now"
  read: boolean;
  href?: string;
}

const SEEDS: Seed[] = [
  {
    key: "n1",
    category: "approval",
    ago: 5 * MINUTE,
    read: false,
    href: "/owner/listings/list-1/preview",
  },
  { key: "n2", category: "return", ago: 30 * MINUTE, read: false, href: "/listings/list-4/edit" },
  { key: "n3", category: "listing", ago: HOUR, read: false, href: "/manager/ota" },
  { key: "n4", category: "system", ago: 2 * HOUR, read: false, href: "/manager/ota" },
  { key: "n5", category: "booking", ago: 3 * HOUR, read: false, href: "/owner/calendar" },
  { key: "n6", category: "message", ago: 4 * HOUR, read: false, href: "/owner/messages" },
  { key: "n7", category: "listing", ago: DAY, read: true, href: "/manager/ota" },
  { key: "n8", category: "approval", ago: DAY + HOUR, read: true, href: "/checklist" },
  { key: "n9", category: "message", ago: 2 * DAY, read: true, href: "/owner/messages" },
  { key: "n10", category: "system", ago: 3 * DAY, read: true },
  { key: "m1", category: "booking", ago: 4 * DAY, read: true, href: "/owner/calendar" },
  { key: "m2", category: "listing", ago: 5 * DAY, read: true, href: "/manager/ota" },
  { key: "m3", category: "approval", ago: 6 * DAY, read: true, href: "/aprobari" },
  { key: "m4", category: "return", ago: 7 * DAY, read: true },
  { key: "m5", category: "message", ago: 7 * DAY + HOUR, read: true, href: "/owner/messages" },
  { key: "m6", category: "system", ago: 7 * DAY + 2 * HOUR, read: true },
  { key: "m7", category: "booking", ago: 14 * DAY, read: true, href: "/owner/calendar" },
  { key: "m8", category: "listing", ago: 14 * DAY + HOUR, read: true, href: "/agent/properties" },
  { key: "m9", category: "approval", ago: 21 * DAY, read: true },
  { key: "m10", category: "system", ago: 30 * DAY, read: true },
];

const TYPE_BY_CATEGORY: Record<NotificationCategory, NotificationType> = {
  approval: "LISTING_APPROVED",
  return: "LISTING_RETURNED",
  listing: "LISTING_PUBLISHED",
  system: "GENERIC",
  booking: "GENERIC",
  message: "GENERIC",
};

/**
 * The 20 demo rows, newest first, with `created_at` relative to `now`.
 * `title` / `body` are i18n keys (`payload.i18nKeys`), the UI category and
 * link travel in the payload.
 */
export function buildMockNotifications(now: Date = new Date()): AppNotification[] {
  return SEEDS.map((s) => {
    const created = new Date(now.getTime() - s.ago).toISOString();
    return {
      id: `notif-${s.key}`,
      organization_id: "org-1",
      user_id: "demo-user",
      type: TYPE_BY_CATEGORY[s.category],
      title: `notificationsPage.items.${s.key}.title`,
      body: `notificationsPage.items.${s.key}.description`,
      payload: { i18nKeys: true, category: s.category, ...(s.href ? { href: s.href } : {}) },
      readAt: s.read ? created : null,
      created_at: created,
      updated_at: created,
    };
  });
}

import type { TFunction } from "i18next";
import type { Role } from "@/lib/roles";
import type {
  AppNotification,
  NotificationCategory,
  NotificationType,
} from "@/types/notification.types";

const CATEGORY_BY_TYPE: Record<NotificationType, NotificationCategory> = {
  LISTING_APPROVED: "approval",
  LISTING_PUBLISHED: "approval",
  LISTING_RETURNED: "return",
  USER_INVITED: "system",
  USER_REMOVED: "system",
  ORG_LIMIT_REACHED: "system",
  SESSION_TERMINATED: "system",
  GENERIC: "system",
};

const CATEGORIES: readonly NotificationCategory[] = [
  "approval",
  "return",
  "listing",
  "system",
  "booking",
  "message",
];

function isCategory(value: unknown): value is NotificationCategory {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);
}

/** The free-form `payload` field, narrowed to the keys the UI reads. */
function payloadField(n: AppNotification, key: string): unknown {
  const p = n.payload;
  if (typeof p !== "object" || p === null) return undefined;
  return (p as Record<string, unknown>)[key];
}

/** UI category: a demo row's `payload.category`, else derived from the API `type`. */
export function notificationCategory(n: AppNotification): NotificationCategory {
  const fromPayload = payloadField(n, "category");
  if (isCategory(fromPayload)) return fromPayload;
  return CATEGORY_BY_TYPE[n.type] ?? "system";
}

/**
 * API `type=` values for a page category filter. `listing`, `booking` and
 * `message` have no API type yet (bookings / messages do not exist), so the
 * real-mode page hides those filter buttons.
 */
export function categoryToTypes(category: NotificationCategory): NotificationType[] {
  return (Object.keys(CATEGORY_BY_TYPE) as NotificationType[]).filter(
    (type) => CATEGORY_BY_TYPE[type] === category,
  );
}

/** Title / body to render: demo rows hold i18n keys (`payload.i18nKeys`), API rows plain text. */
export function notificationText(
  n: AppNotification,
  t: TFunction,
): { title: string; body: string } {
  if (payloadField(n, "i18nKeys") === true) {
    return { title: t(n.title), body: n.body ? t(n.body) : "" };
  }
  return { title: n.title, body: n.body ?? "" };
}

/** Where a click on the notification goes: `payload.href`, else the listing screen for the role. */
export function notificationHref(n: AppNotification, role: Role): string | null {
  const href = payloadField(n, "href");
  if (typeof href === "string" && href.startsWith("/")) return href;
  const listingId = payloadField(n, "listingId");
  if (typeof listingId !== "string" || !listingId) return null;
  const id = encodeURIComponent(listingId);
  switch (role) {
    case "AGENT":
      return `/listings/${id}/edit`;
    case "PUBLISHING_MANAGER":
    case "ORG_ADMIN":
      return `/manager/listings/${id}/review`;
    case "OWNER":
      return `/owner/listings/${id}/preview`;
    default:
      return null;
  }
}

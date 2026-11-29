import { describe, expect, it } from "vitest";
import type { TFunction } from "i18next";
import {
  categoryToTypes,
  notificationCategory,
  notificationHref,
  notificationText,
} from "@/lib/notification-display";
import type { AppNotification, NotificationType } from "@/types/notification.types";

function row(
  type: NotificationType,
  payload: unknown = null,
  extra: Partial<AppNotification> = {},
) {
  return {
    id: "n1",
    organization_id: "org-1",
    user_id: "u1",
    type,
    title: "Listing returned",
    body: "Fix the photos",
    payload,
    readAt: null,
    created_at: "2026-11-29T10:00:00.000Z",
    updated_at: "2026-11-29T10:00:00.000Z",
    ...extra,
  } satisfies AppNotification;
}

const t = ((key: string) => `t:${key}`) as unknown as TFunction;

describe("notificationCategory", () => {
  it.each([
    ["LISTING_APPROVED", "approval"],
    ["LISTING_PUBLISHED", "approval"],
    ["LISTING_RETURNED", "return"],
    ["USER_INVITED", "system"],
    ["USER_REMOVED", "system"],
    ["ORG_LIMIT_REACHED", "system"],
    ["SESSION_TERMINATED", "system"],
    ["GENERIC", "system"],
  ] as const)("maps %s to %s", (type, category) => {
    expect(notificationCategory(row(type))).toBe(category);
  });

  it("prefers a valid payload.category (demo rows)", () => {
    expect(notificationCategory(row("GENERIC", { category: "booking" }))).toBe("booking");
    expect(notificationCategory(row("GENERIC", { category: "nope" }))).toBe("system");
  });
});

describe("categoryToTypes", () => {
  it("lists the API types of a category", () => {
    expect(categoryToTypes("approval")).toEqual(["LISTING_APPROVED", "LISTING_PUBLISHED"]);
    expect(categoryToTypes("return")).toEqual(["LISTING_RETURNED"]);
    expect(categoryToTypes("system")).toHaveLength(5);
  });

  it("has no API types for demo-only categories", () => {
    expect(categoryToTypes("listing")).toEqual([]);
    expect(categoryToTypes("booking")).toEqual([]);
    expect(categoryToTypes("message")).toEqual([]);
  });
});

describe("notificationText", () => {
  it("returns the raw strings of an API row", () => {
    expect(notificationText(row("LISTING_RETURNED"), t)).toEqual({
      title: "Listing returned",
      body: "Fix the photos",
    });
    expect(notificationText(row("GENERIC", null, { body: null }), t).body).toBe("");
  });

  it("translates the keys of a demo row", () => {
    const n = row("GENERIC", { i18nKeys: true }, { title: "a.title", body: "a.body" });
    expect(notificationText(n, t)).toEqual({ title: "t:a.title", body: "t:a.body" });
  });
});

describe("notificationHref", () => {
  const listing = row("LISTING_RETURNED", { listingId: "l-1", status: "RETURNED_TO_AGENT" });

  it("uses payload.href first", () => {
    expect(notificationHref(row("GENERIC", { href: "/manager/ota" }), "AGENT")).toBe(
      "/manager/ota",
    );
  });

  it.each([
    ["AGENT", "/listings/l-1/edit"],
    ["PUBLISHING_MANAGER", "/manager/listings/l-1/review"],
    ["ORG_ADMIN", "/manager/listings/l-1/review"],
    ["OWNER", "/owner/listings/l-1/preview"],
    ["DEVELOPER", null],
    ["SYSTEM_ADMINISTRATOR", null],
  ] as const)("routes a listing payload for %s", (role, href) => {
    expect(notificationHref(listing, role)).toBe(href);
  });

  it("returns null without a link payload", () => {
    expect(notificationHref(row("GENERIC", { kind: "security" }), "AGENT")).toBeNull();
    expect(notificationHref(row("GENERIC"), "AGENT")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  AUDIT_ACTIONS,
  auditActionLabel,
  auditDetails,
  auditResource,
  auditSummary,
  auditTone,
  type AuditI18n,
} from "@/lib/audit-display";
import type { AuditLogEntry } from "@/types/audit.types";
import en from "@/locales/en.json";
import ro from "@/locales/ro.json";

function entry(extra: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    id: "a1",
    organization_id: "org-1",
    actor_id: "u1",
    action: "listing.approve",
    entity: "Listing",
    entityId: "l1",
    before: null,
    after: null,
    ipAddress: null,
    userAgent: null,
    created_at: "2026-11-29T10:00:00.000Z",
    updated_at: "2026-11-29T10:00:00.000Z",
    actor: { id: "u1", name: "Maria Ionescu", email: "m@x.ro", role: "PUBLISHING_MANAGER" },
    organization: { id: "org-1", name: "Vila Oana SRL" },
    ...extra,
  };
}

const KNOWN = new Set(["audit.actions.listing_approve", "audit.actions.user_role_change"]);
const i18n = {
  exists: (key: string) => KNOWN.has(key),
  t: (key: string, opts?: Record<string, unknown>) =>
    opts ? `t:${key}:${JSON.stringify(opts)}` : `t:${key}`,
} as unknown as AuditI18n;

describe("auditActionLabel", () => {
  it("translates audit.actions.<action> with . and - as _", () => {
    expect(auditActionLabel("listing.approve", i18n)).toBe("t:audit.actions.listing_approve");
    expect(auditActionLabel("user.role-change", i18n)).toBe("t:audit.actions.user_role_change");
  });

  it("falls back to the raw action when no key exists", () => {
    expect(auditActionLabel("thing.unknown", i18n)).toBe("thing.unknown");
  });

  it("has a label for every AUDIT_ACTIONS entry in both locales", () => {
    for (const action of AUDIT_ACTIONS) {
      const key = action.replace(/[.-]/g, "_");
      expect(en.audit.actions).toHaveProperty(key);
      expect(ro.audit.actions).toHaveProperty(key);
    }
  });
});

describe("auditTone", () => {
  it.each([
    ["ota.sync_error", "error"],
    ["listing.return", "warning"],
    ["listing.approve", "neutral"],
  ])("%s → %s", (action, tone) => {
    expect(auditTone(action)).toBe(tone);
  });
});

describe("auditResource", () => {
  it("prefers the demo label, else entity + id, else the entity", () => {
    expect(auditResource(entry({ entityLabel: "Vila Oana" }))).toBe("Vila Oana");
    expect(auditResource(entry())).toBe("Listing l1");
    expect(auditResource(entry({ entityId: null }))).toBe("Listing");
  });
});

describe("auditSummary", () => {
  it("uses the demo summary when present", () => {
    expect(auditSummary(entry({ summary: "Demo text" }), i18n)).toBe("Demo text");
  });

  it("generates audit.summary from actor, action label and resource", () => {
    expect(auditSummary(entry(), i18n)).toBe(
      `t:audit.summary:${JSON.stringify({
        actor: "Maria Ionescu",
        action: "t:audit.actions.listing_approve",
        resource: "Listing l1",
      })}`,
    );
  });

  it("names the system for rows without an actor", () => {
    expect(auditSummary(entry({ actor: null }), i18n)).toContain('"actor":"t:audit.system"');
  });
});

describe("auditDetails", () => {
  it("flattens a single side without a prefix", () => {
    expect(auditDetails(entry({ after: { listing: "Vila Oana", checklist: "100%" } }))).toEqual([
      { label: "listing", value: "Vila Oana" },
      { label: "checklist", value: "100%" },
    ]);
  });

  it("prefixes both sides and flattens nested objects, arrays and nulls", () => {
    expect(
      auditDetails(
        entry({
          before: { status: "PENDING_APPROVAL", meta: { count: 2, ok: true } },
          after: { status: "APPROVED", tags: ["a", "b"], note: null, list: [{ x: 1 }] },
          ipAddress: "10.0.0.1",
          userAgent: "Chrome",
        }),
      ),
    ).toEqual([
      { label: "before.status", value: "PENDING_APPROVAL" },
      { label: "before.meta.count", value: "2" },
      { label: "before.meta.ok", value: "true" },
      { label: "after.status", value: "APPROVED" },
      { label: "after.tags", value: "a, b" },
      { label: "after.note", value: "—" },
      { label: "after.list", value: '[{"x":1}]' },
      { label: "ip", labelKey: "audit.ip", value: "10.0.0.1" },
      { label: "userAgent", labelKey: "audit.userAgent", value: "Chrome" },
    ]);
  });

  it("labels a primitive side by its name and returns nothing for an empty row", () => {
    expect(auditDetails(entry({ after: "done" }))).toEqual([{ label: "after", value: "done" }]);
    expect(auditDetails(entry())).toEqual([]);
  });

  it("shows empty objects and arrays instead of dropping or blanking them", () => {
    expect(
      auditDetails(entry({ before: { pricing: {}, amenities: [] }, after: { pricing: { a: 1 } } })),
    ).toEqual([
      { label: "before.pricing", value: "{}" },
      { label: "before.amenities", value: "[]" },
      { label: "after.pricing.a", value: "1" },
    ]);
    expect(auditDetails(entry({ after: {} }))).toEqual([{ label: "after", value: "{}" }]);
  });
});

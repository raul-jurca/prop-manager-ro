import type { i18n as I18n } from "i18next";
import type { AuditLogEntry } from "@/types/audit.types";

/**
 * Every action string the API writes (api/CLAUDE.md §3 AUDIT), plus the demo-only
 * `auth.login` and `ota.sync_error`. Drives the `/admin/audit-log` action filter.
 */
export const AUDIT_ACTIONS = [
  "listing.create",
  "listing.update",
  "listing.transition",
  "listing.approve",
  "listing.return",
  "listing.suspend",
  "listing.publish",
  "property.create",
  "property.update",
  "user.invite",
  "user.update",
  "user.role-change",
  "user.toggle-status",
  "user.remove",
  "user.restore",
  "user.resend-invite",
  "organization.create",
  "organization.update",
  "organization.replace",
  "organization.delete",
  "branding.update",
  "ota.connect",
  "ota.disconnect",
  "ota.resync",
  "ota.sync_error",
  "ota.webhook.booking_import",
  "ota.webhook.booking_cancel",
  "ota.webhook.channel_status",
  "session.terminate",
  "session.terminateAll",
  "session.notify",
  "file.commit",
  "notification.mark_read",
  "notification.mark_all_read",
  "notification.delete",
  "notification.delete_read",
  "auth.login",
  "auth.password_reset_requested",
  "auth.password_reset_confirmed",
] as const;

/** The i18n surface the helpers need (`useTranslation().i18n` satisfies it). */
export type AuditI18n = Pick<I18n, "t" | "exists">;

export type AuditTone = "error" | "warning" | "neutral";

export interface AuditDetail {
  label: string;
  value: string;
  /** i18n key for a fixed label (IP, user agent); `label` is the raw JSON path otherwise. */
  labelKey?: string;
}

/** `audit.actions.<action with . and - as _>`; the raw action when no label exists. */
export function auditActionLabel(action: string, i18n: AuditI18n): string {
  const key = `audit.actions.${action.replace(/[.-]/g, "_")}`;
  return i18n.exists(key) ? i18n.t(key) : action;
}

export function auditTone(action: string): AuditTone {
  if (action === "ota.sync_error") return "error";
  if (action === "listing.return") return "warning";
  return "neutral";
}

/** What the row touched: the demo label, else `Entity id` (or just the entity). */
export function auditResource(entry: AuditLogEntry): string {
  if (entry.entityLabel) return entry.entityLabel;
  return entry.entityId ? `${entry.entity} ${entry.entityId}` : entry.entity;
}

/** The demo sentence, else "<actor> — <action> — <resource>" (`audit.summary`). */
export function auditSummary(entry: AuditLogEntry, i18n: AuditI18n): string {
  if (entry.summary) return entry.summary;
  return i18n.t("audit.summary", {
    actor: entry.actor?.name ?? i18n.t("audit.system"),
    action: auditActionLabel(entry.action, i18n),
    resource: auditResource(entry),
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value) && value.length === 0) return "[]";
  if (Array.isArray(value) && value.every((v) => !isRecord(v) && !Array.isArray(v))) {
    return value.map(formatValue).join(", ");
  }
  return JSON.stringify(value);
}

function flatten(value: unknown, prefix: string, out: AuditDetail[]): void {
  if (isRecord(value) && Object.keys(value).length === 0) {
    out.push({ label: prefix, value: "{}" });
    return;
  }
  if (isRecord(value)) {
    for (const [key, nested] of Object.entries(value)) {
      flatten(nested, prefix ? `${prefix}.${key}` : key, out);
    }
    return;
  }
  out.push({ label: prefix, value: formatValue(value) });
}

/**
 * `before` / `after` flattened into label → string pairs (nested keys joined with
 * dots; the `before.` / `after.` prefix is dropped when only one side is an object),
 * then the IP and user agent when present.
 */
export function auditDetails(entry: AuditLogEntry): AuditDetail[] {
  const out: AuditDetail[] = [];
  const sides = [
    ["before", entry.before],
    ["after", entry.after],
  ] as const;
  const present = sides.filter(([, value]) => value != null);
  for (const [name, value] of present) {
    const bare = present.length === 1 && isRecord(value) && Object.keys(value).length > 0;
    flatten(value, bare ? "" : name, out);
  }
  if (entry.ipAddress) out.push({ label: "ip", labelKey: "audit.ip", value: entry.ipAddress });
  if (entry.userAgent) {
    out.push({ label: "userAgent", labelKey: "audit.userAgent", value: entry.userAgent });
  }
  return out;
}

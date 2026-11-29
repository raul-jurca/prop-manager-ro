// Pure display helpers for message threads (`/owner/messages`).
import { format, isSameDay, isValid, parseISO } from "date-fns";
import type { TFunction } from "i18next";
import { dateFnsLocale } from "@/lib/format-date";
import type { Message, MessageParticipant, MessageThread } from "@/types/message.types";

/** The other participant of a two-party thread (`undefined` when the caller is alone in it). */
export function counterpart(thread: MessageThread, myId: string): MessageParticipant | undefined {
  return thread.participants.find((p) => p.id !== myId);
}

const AVATAR_COLORS = [
  "bg-indigo-500",
  "bg-emerald-500",
  "bg-rose-500",
  "bg-amber-500",
  "bg-sky-500",
  "bg-violet-500",
  "bg-teal-500",
  "bg-fuchsia-500",
] as const;

/** A stable avatar background class for an id (same id → same color). */
export function avatarColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/** One-line preview: whitespace collapsed, cut at `max` characters with an ellipsis. */
export function messagePreview(text: string, max = 60): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** The text to show for a message: the demo-only `body_key` translated when present, else `body`. */
export function messageText(message: Pick<Message, "body" | "body_key">, t: TFunction): string {
  return message.body_key ? t(message.body_key) : message.body;
}

/**
 * A message's time in the UI language: `HH:mm` when sent on `now`'s day, else the short date
 * plus the time (`29 Nov, 14:05`). An unparseable value is returned as-is.
 */
export function messageTime(iso: string, language: string, now: Date = new Date()): string {
  const date = parseISO(iso);
  if (!isValid(date)) return iso;
  return format(date, isSameDay(date, now) ? "HH:mm" : "d MMM, HH:mm", {
    locale: dateFnsLocale(language),
  });
}

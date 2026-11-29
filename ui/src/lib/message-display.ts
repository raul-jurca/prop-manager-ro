// Pure display helpers for message threads (`/owner/messages`).
import type { MessageParticipant, MessageThread } from "@/types/message.types";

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

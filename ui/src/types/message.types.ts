// Messages — the wire shapes of `/api/messages` (api/CLAUDE.md §3 MESSAGES MODULE).
import type { Role } from "@/lib/roles";

export interface MessageParticipant {
  id: string;
  /** "First Last", trimmed. */
  name: string;
  initials: string;
  role: Role;
}

/** `MessageResponse`. */
export interface Message {
  id: string;
  thread_id: string;
  from_user: MessageParticipant;
  body: string;
  created_at: string;
  /** Demo mode only: an i18n key to render instead of `body` (`t(body_key)`). Never sent by the API. */
  body_key?: string;
}

/** `ThreadSummary` — a two-party thread about a property, as the caller sees it. */
export interface MessageThread {
  id: string;
  subject: string;
  property: { id: string; name: string } | null;
  /** Both participants, the caller included. */
  participants: MessageParticipant[];
  last_message: Message | null;
  last_message_at: string;
  /** Messages from the other participant newer than the caller's last read. */
  unread_count: number;
  created_at: string;
}

export interface ThreadsQuery {
  propertyId?: string;
  page?: number;
  limit?: number;
}

export interface ThreadsPage {
  data: MessageThread[];
  /** `unread` = the caller's threads with unread messages, independent of filters / paging. */
  meta: { total: number; page: number; limit: number; unread: number };
}

export interface MessagesQuery {
  page?: number;
  limit?: number;
}

/** A page of a thread's messages, **newest first**. */
export interface MessagesPage {
  data: Message[];
  meta: { total: number; page: number; limit: number };
}

/** Finds or creates the property's thread with the recipient (resolved by the API when omitted). */
export interface StartThreadInput {
  propertyId: string;
  recipientId?: string;
  subject?: string;
  body: string;
}

export interface MarkThreadReadResult {
  threadId: string;
  lastReadAt: string;
}

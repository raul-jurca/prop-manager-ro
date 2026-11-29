import { Prisma, Role } from "@prisma/client";
import { toPersonName } from "../listings/listing.mapper";

/** The user columns every message wire shape exposes. */
export const PARTICIPANT_USER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  avatarInitials: true,
  role: true,
} as const satisfies Prisma.UserSelect;

export type ParticipantUser = Prisma.UserGetPayload<{ select: typeof PARTICIPANT_USER_SELECT }>;

export const MESSAGE_INCLUDE = {
  fromUser: { select: PARTICIPANT_USER_SELECT },
} as const satisfies Prisma.MessageInclude;

export type MessageWithSender = Prisma.MessageGetPayload<{ include: typeof MESSAGE_INCLUDE }>;

/** Thread + property, participants (stable order) and the newest message. */
export const THREAD_INCLUDE = {
  property: { select: { id: true, name: true } },
  participants: {
    select: { user: { select: PARTICIPANT_USER_SELECT } },
    orderBy: { id: "asc" },
  },
  messages: {
    include: MESSAGE_INCLUDE,
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    take: 1,
  },
} as const satisfies Prisma.MessageThreadInclude;

export type ThreadWithRelations = Prisma.MessageThreadGetPayload<{
  include: typeof THREAD_INCLUDE;
}>;

export interface MessageParticipant {
  id: string;
  /** "First Last", trimmed. */
  name: string;
  initials: string;
  role: Role;
}

export interface MessageResponse {
  id: string;
  thread_id: string;
  from_user: MessageParticipant;
  body: string;
  created_at: string;
}

export interface ThreadSummary {
  id: string;
  subject: string;
  property: { id: string; name: string } | null;
  /** Both participants, the caller included. */
  participants: MessageParticipant[];
  last_message: MessageResponse | null;
  last_message_at: string;
  /** Messages from the other participant newer than the caller's `lastReadAt`. */
  unread_count: number;
  created_at: string;
}

export function toMessageParticipant(user: ParticipantUser): MessageParticipant {
  return {
    id: user.id,
    name: toPersonName(user),
    initials: user.avatarInitials,
    role: user.role,
  };
}

export function toMessageResponse(message: MessageWithSender): MessageResponse {
  return {
    id: message.id,
    thread_id: message.thread_id,
    from_user: toMessageParticipant(message.fromUser),
    body: message.body,
    created_at: message.created_at.toISOString(),
  };
}

export function toThreadSummary(thread: ThreadWithRelations, unreadCount: number): ThreadSummary {
  const [last] = thread.messages;
  return {
    id: thread.id,
    subject: thread.subject,
    property: thread.property,
    participants: thread.participants.map((p) => toMessageParticipant(p.user)),
    last_message: last ? toMessageResponse(last) : null,
    last_message_at: thread.lastMessageAt.toISOString(),
    unread_count: unreadCount,
    created_at: thread.created_at.toISOString(),
  };
}

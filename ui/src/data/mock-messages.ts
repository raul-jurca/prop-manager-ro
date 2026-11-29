// Demo message threads (mock mode): the old `/owner/messages` conversations as two-party threads
// between the demo owner and mock staff users, with times relative to `now`. Bodies are
// `messages.mock.*` i18n keys (`body_key`); the store keeps each participant's last read so the
// unread counts follow whichever demo role is active.
import { properties, users, type User } from "@/data/mockData";
import type { Message, MessageParticipant } from "@/types/message.types";

/** A stored thread — the mock service derives the per-caller `MessageThread` from it. */
export interface MockThreadRow {
  id: string;
  subject: string;
  property: { id: string; name: string } | null;
  participant_ids: string[];
  /** Last read instant per participant id (`null` = never read). */
  last_read_at: Record<string, string | null>;
  last_message_at: string;
  created_at: string;
}

export interface MockMessagesStore {
  threads: MockThreadRow[];
  messages: Message[];
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function toParticipant(user: User): MessageParticipant {
  return { id: user.id, name: user.name, initials: user.avatar_initials, role: user.role };
}

interface ThreadSeed {
  key: string;
  propertyId: string;
  staffId: string;
  /**
   * `fromOwner` + how long before `now` the message was sent; `key` overrides the default
   * `messages.mock.{thread}m{n}` body key.
   */
  messages: Array<{ fromOwner: boolean; ago: number; key?: string }>;
  /** How many of the trailing staff messages the owner has not read yet. */
  unreadForOwner: number;
}

const OWNER_ID = "user-owner";

const SEEDS: ThreadSeed[] = [
  {
    key: "c1",
    propertyId: "prop-2",
    staffId: "user-agent",
    messages: [
      { fromOwner: false, ago: 4 * HOUR },
      { fromOwner: true, ago: 3 * HOUR + 47 * MINUTE },
      { fromOwner: false, ago: 3 * HOUR + 45 * MINUTE },
      { fromOwner: true, ago: 3 * HOUR + 42 * MINUTE },
      { fromOwner: false, ago: 3 * HOUR + 41 * MINUTE },
      { fromOwner: true, ago: 3 * HOUR + 17 * MINUTE },
      { fromOwner: false, ago: 2 * HOUR + 32 * MINUTE },
      { fromOwner: false, ago: 2 * HOUR },
    ],
    unreadForOwner: 2,
  },
  {
    key: "c2",
    propertyId: "prop-1",
    staffId: "user-agent-2",
    messages: [
      { fromOwner: false, ago: DAY + 2 * HOUR },
      { fromOwner: true, ago: DAY + HOUR + 40 * MINUTE },
      { fromOwner: false, ago: DAY + HOUR + 38 * MINUTE },
    ],
    unreadForOwner: 0,
  },
  {
    key: "c3",
    propertyId: "prop-4",
    staffId: "user-super",
    messages: [
      { fromOwner: false, ago: 3 * DAY + 3 * HOUR },
      // The old route's c3m2 thanks "Diana"; this thread's counterpart is Elena Vasile.
      { fromOwner: true, ago: 3 * DAY + 2 * HOUR + 30 * MINUTE, key: "messages.mock.c3m2Elena" },
      { fromOwner: false, ago: 3 * DAY + 2 * HOUR + 28 * MINUTE },
    ],
    unreadForOwner: 0,
  },
];

function userById(id: string): User {
  const user = users.find((u) => u.id === id);
  if (!user) throw new Error(`No mock user ${id}`);
  return user;
}

export function buildMockThreads(now: Date = new Date()): MockMessagesStore {
  const at = (ago: number) => new Date(now.getTime() - ago).toISOString();
  const owner = toParticipant(userById(OWNER_ID));
  const threads: MockThreadRow[] = [];
  const messages: Message[] = [];

  for (const seed of SEEDS) {
    const threadId = `thread-${seed.key}`;
    const staff = toParticipant(userById(seed.staffId));
    const rows: Message[] = seed.messages.map((m, i) => {
      const key = m.key ?? `messages.mock.${seed.key}m${i + 1}`;
      return {
        id: `msg-${seed.key}-${i + 1}`,
        thread_id: threadId,
        from_user: m.fromOwner ? owner : staff,
        body: key,
        body_key: key,
        created_at: at(m.ago),
      };
    });
    const last = rows[rows.length - 1].created_at;
    const ownerRead = rows[rows.length - 1 - seed.unreadForOwner].created_at;
    const property = properties.find((p) => p.id === seed.propertyId);
    threads.push({
      id: threadId,
      subject: property?.name ?? seed.propertyId,
      property: property ? { id: property.id, name: property.name } : null,
      participant_ids: [OWNER_ID, seed.staffId],
      last_read_at: { [OWNER_ID]: ownerRead, [seed.staffId]: last },
      last_message_at: last,
      created_at: rows[0].created_at,
    });
    messages.push(...rows);
  }

  return { threads, messages };
}

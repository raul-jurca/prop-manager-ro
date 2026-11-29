import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { paginate, toQueryString } from "@/lib/pagination";
import { readStoredRole } from "@/lib/demo-role";
import {
  buildMockThreads,
  toParticipant,
  type MockMessagesStore,
  type MockThreadRow,
} from "@/data/mock-messages";
import { getUserByRole, listings, properties, users, type User } from "@/data/mockData";
import type {
  MarkThreadReadResult,
  Message,
  MessagesPage,
  MessagesQuery,
  MessageThread,
  StartThreadInput,
  ThreadsPage,
  ThreadsQuery,
} from "@/types/message.types";

/** Default page sizes (the API's defaults too). */
const THREADS_PAGE_SIZE = 20;
export const MESSAGES_PAGE_SIZE = 50;

const BODY_MAX = 4000;

// One in-memory store so sends / reads persist across navigation (demo mode).
let _store: MockMessagesStore | null = null;
let _createdCount = 0;

/** Test hook: forget the demo threads so the next call starts from the seed again. */
export function resetMockMessages(): void {
  _store = null;
}

function store(): MockMessagesStore {
  if (_store === null) _store = buildMockThreads();
  return _store;
}

/** The demo user acting in mock mode. */
function me(): User {
  return getUserByRole(readStoredRole());
}

function notFound(what = "Thread"): ApiError {
  return new ApiError(404, `${what} not found`, { code: "NOT_FOUND" });
}

function validationError(message: string): ApiError {
  return new ApiError(400, message, { code: "VALIDATION_ERROR" });
}

function cleanBody(body: string): string {
  const text = body.trim();
  if (!text || text.length > BODY_MAX) throw validationError("body must be 1..4000 characters");
  return text;
}

function threadMessages(threadId: string): Message[] {
  return store().messages.filter((m) => m.thread_id === threadId);
}

function unreadCount(row: MockThreadRow, userId: string): number {
  const lastRead = row.last_read_at[userId] ?? null;
  return threadMessages(row.id).filter(
    (m) => m.from_user.id !== userId && (lastRead === null || m.created_at > lastRead),
  ).length;
}

function toSummary(row: MockThreadRow, userId: string): MessageThread {
  const msgs = threadMessages(row.id);
  const participants = row.participant_ids
    .map((id) => users.find((u) => u.id === id))
    .filter((u): u is User => u !== undefined)
    .map(toParticipant);
  return {
    id: row.id,
    subject: row.subject,
    property: row.property,
    participants,
    last_message: msgs.reduce<Message | null>(
      (latest, m) => (latest === null || m.created_at >= latest.created_at ? m : latest),
      null,
    ),
    last_message_at: row.last_message_at,
    unread_count: unreadCount(row, userId),
    created_at: row.created_at,
  };
}

function myThreads(userId: string): MockThreadRow[] {
  return store().threads.filter((t) => t.participant_ids.includes(userId));
}

function findMine(threadId: string, userId: string): MockThreadRow {
  const row = myThreads(userId).find((t) => t.id === threadId);
  if (!row) throw notFound();
  return row;
}

function updateThread(row: MockThreadRow): void {
  const s = store();
  _store = { ...s, threads: s.threads.map((t) => (t.id === row.id ? row : t)) };
}

/** Appends a message and moves the thread's `last_message_at` and the sender's last read. */
function append(row: MockThreadRow, sender: User, body: string): Message {
  const s = store();
  const created = new Date().toISOString();
  const message: Message = {
    id: `msg-new-${++_createdCount}`,
    thread_id: row.id,
    from_user: toParticipant(sender),
    body,
    created_at: created,
  };
  _store = { ...s, messages: [...s.messages, message] };
  updateThread({
    ...row,
    last_message_at: created,
    last_read_at: { ...row.last_read_at, [sender.id]: created },
  });
  return message;
}

const isActive = (u: User | undefined): u is User => u?.status === "ACTIVE";

/** Recipient rules of the API (api/CLAUDE.md §3 MESSAGES MODULE), on the mock users. */
function resolveRecipient(caller: User, propertyId: string, recipientId?: string): User {
  const property = properties.find((p) => p.id === propertyId);
  if (!property || (caller.role === "OWNER" && property.owner_id !== caller.id)) {
    throw notFound("Property");
  }
  const propertyListings = listings.filter((l) => l.property_id === propertyId);

  if (recipientId !== undefined) {
    const user = users.find((u) => u.id === recipientId);
    const related =
      user !== undefined &&
      (user.id === property.owner_id ||
        propertyListings.some((l) => l.assigned_agent_id === user.id) ||
        ((user.role === "ORG_ADMIN" || user.role === "PUBLISHING_MANAGER") &&
          user.organization_id === caller.organization_id));
    if (!isActive(user) || user.id === caller.id || !related) {
      throw validationError("recipientId is not a valid recipient for this property");
    }
    return user;
  }

  let recipient: User | undefined;
  if (caller.role === "OWNER") {
    recipient = [...propertyListings]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map((l) => users.find((u) => u.id === l.assigned_agent_id))
      .find(isActive);
  } else {
    const owner = users.find((u) => u.id === property.owner_id);
    recipient = isActive(owner) ? owner : undefined;
  }
  if (!recipient || recipient.id === caller.id) {
    throw new ApiError(422, "No recipient for this property", { code: "NO_RECIPIENT" });
  }
  return recipient;
}

function mockListThreads(query: ThreadsQuery): ThreadsPage {
  const userId = me().id;
  const mine = myThreads(userId);
  const rows = mine
    .filter((t) => !query.propertyId || t.property?.id === query.propertyId)
    .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
  const { data, meta } = paginate(rows, query.page ?? 1, query.limit ?? THREADS_PAGE_SIZE);
  return {
    data: data.map((t) => toSummary(t, userId)),
    meta: { ...meta, unread: mine.filter((t) => unreadCount(t, userId) > 0).length },
  };
}

function mockStartThread(input: StartThreadInput): MessageThread {
  const caller = me();
  const body = cleanBody(input.body);
  const recipient = resolveRecipient(caller, input.propertyId, input.recipientId);
  const pair = [caller.id, recipient.id];
  let row = store().threads.find(
    (t) =>
      t.property?.id === input.propertyId &&
      t.participant_ids.length === 2 &&
      pair.every((id) => t.participant_ids.includes(id)),
  );
  if (!row) {
    const property = properties.find((p) => p.id === input.propertyId);
    const created = new Date().toISOString();
    row = {
      id: `thread-new-${++_createdCount}`,
      subject: input.subject?.trim() || property?.name || input.propertyId,
      property: property ? { id: property.id, name: property.name } : null,
      participant_ids: pair,
      last_read_at: { [caller.id]: null, [recipient.id]: null },
      last_message_at: created,
      created_at: created,
    };
    _store = { ...store(), threads: [...store().threads, row] };
  }
  append(row, caller, body);
  return toSummary(findMine(row.id, caller.id), caller.id);
}

function mockMarkRead(threadId: string): MarkThreadReadResult {
  const userId = me().id;
  const row = findMine(threadId, userId);
  const now = new Date().toISOString();
  const newest = row.last_message_at > now ? row.last_message_at : now;
  updateThread({ ...row, last_read_at: { ...row.last_read_at, [userId]: newest } });
  return { threadId, lastReadAt: newest };
}

const threadPath = (id: string) => `/messages/threads/${encodeURIComponent(id)}`;

export const messagesService = {
  async listThreads(query: ThreadsQuery = {}): Promise<ThreadsPage> {
    if (USE_MOCKS) {
      await delay(200);
      return mockListThreads(query);
    }
    return apiClient.get<ThreadsPage>(
      `/messages/threads${toQueryString({ propertyId: query.propertyId, page: query.page, limit: query.limit })}`,
    );
  },

  async getThread(id: string): Promise<MessageThread> {
    if (USE_MOCKS) {
      await delay(150);
      const userId = me().id;
      return toSummary(findMine(id, userId), userId);
    }
    const res = await apiClient.get<{ data: MessageThread }>(threadPath(id));
    return res.data;
  },

  /** A page of the thread's messages, newest first. */
  async listMessages(id: string, query: MessagesQuery = {}): Promise<MessagesPage> {
    if (USE_MOCKS) {
      await delay(150);
      findMine(id, me().id);
      const rows = threadMessages(id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      return paginate(rows, query.page ?? 1, query.limit ?? MESSAGES_PAGE_SIZE);
    }
    return apiClient.get<MessagesPage>(
      `${threadPath(id)}/messages${toQueryString({ page: query.page, limit: query.limit })}`,
    );
  },

  /** Finds or creates the property's thread with the recipient and appends `body`. */
  async startThread(input: StartThreadInput): Promise<MessageThread> {
    if (USE_MOCKS) {
      await delay(300);
      return mockStartThread(input);
    }
    const res = await apiClient.post<{ data: MessageThread }>("/messages/threads", input);
    return res.data;
  },

  async send(threadId: string, body: string): Promise<Message> {
    if (USE_MOCKS) {
      await delay(200);
      const caller = me();
      const text = cleanBody(body);
      return append(findMine(threadId, caller.id), caller, text);
    }
    const res = await apiClient.post<{ data: Message }>(`${threadPath(threadId)}/messages`, {
      body,
    });
    return res.data;
  },

  async markRead(threadId: string): Promise<MarkThreadReadResult> {
    if (USE_MOCKS) {
      await delay(100);
      return mockMarkRead(threadId);
    }
    const res = await apiClient.post<{ data: MarkThreadReadResult }>(
      `${threadPath(threadId)}/read`,
      {},
    );
    return res.data;
  },
};

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { nextPage } from "@/lib/pagination";
import { MESSAGES_PAGE_SIZE, messagesService } from "@/services/messages.service";
import type { Message, MessagesPage, StartThreadInput, ThreadsQuery } from "@/types/message.types";

export const messageKeys = {
  all: ["messages"] as const,
  threadLists: ["messages", "threads"] as const,
  threads: (query: ThreadsQuery) => ["messages", "threads", query] as const,
  /** The nav badge: page 1 of 1 thread, read for `meta.unread`. */
  preview: ["messages", "preview"] as const,
  thread: (id: string) => ["messages", "thread", id] as const,
  messages: (id: string) => ["messages", "messages", id] as const,
};

/**
 * Refetch what a change in one thread affects: the thread lists, the unread badge and that
 * thread — plus its messages when a message was added (a read marker leaves them as they are,
 * and other threads' loaded message pages are never refetched).
 */
export function invalidateMessageThread(
  qc: QueryClient,
  threadId: string,
  { messages }: { messages: boolean },
): void {
  void qc.invalidateQueries({ queryKey: messageKeys.threadLists });
  void qc.invalidateQueries({ queryKey: messageKeys.preview });
  void qc.invalidateQueries({ queryKey: messageKeys.thread(threadId) });
  if (messages) void qc.invalidateQueries({ queryKey: messageKeys.messages(threadId) });
}

/**
 * The loaded pages (each newest first) as one list, oldest → newest, without duplicates: paging is
 * by offset, so a message arriving between two page loads shifts the next page by one row.
 */
export function flattenThreadMessages(pages: MessagesPage[]): Message[] {
  const byId = new Map<string, Message>();
  for (const page of pages) for (const m of page.data) if (!byId.has(m.id)) byId.set(m.id, m);
  return [...byId.values()].sort(
    (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  );
}

/** The caller's threads, newest activity first. */
export function useMessageThreads(query: ThreadsQuery = {}) {
  return useQuery({
    queryKey: messageKeys.threads(query),
    queryFn: () => messagesService.listThreads(query),
  });
}

/** Number of the caller's threads with unread messages (independent of filters / paging). */
export function useUnreadThreadCount() {
  return useQuery({
    queryKey: messageKeys.preview,
    queryFn: () => messagesService.listThreads({ page: 1, limit: 1 }),
    select: (page) => page.meta.unread,
  });
}

export function useMessageThread(id: string) {
  return useQuery({
    queryKey: messageKeys.thread(id),
    queryFn: () => messagesService.getThread(id),
    enabled: !!id,
  });
}

/** A thread's messages, newest first, `MESSAGES_PAGE_SIZE` per page ("load older" = `fetchNextPage`). */
export function useThreadMessages(id: string) {
  return useInfiniteQuery({
    queryKey: messageKeys.messages(id),
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      messagesService.listMessages(id, { page: pageParam, limit: MESSAGES_PAGE_SIZE }),
    getNextPageParam: nextPage,
    enabled: !!id,
  });
}

export function useStartThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: StartThreadInput) => messagesService.startThread(input),
    onSuccess: (thread) => invalidateMessageThread(qc, thread.id, { messages: true }),
  });
}

export function useSendMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, body }: { threadId: string; body: string }) =>
      messagesService.send(threadId, body),
    onSuccess: (_message, { threadId }) =>
      invalidateMessageThread(qc, threadId, { messages: true }),
  });
}

export function useMarkThreadRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (threadId: string) => messagesService.markRead(threadId),
    onSuccess: (_result, threadId) => invalidateMessageThread(qc, threadId, { messages: false }),
  });
}

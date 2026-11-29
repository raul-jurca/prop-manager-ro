import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ArrowLeft, MessageSquare, Send } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useMobileState } from "@/hooks/use-mobile";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/shared/query-error-state";
import {
  flattenThreadMessages,
  useMarkThreadRead,
  useMessageThreads,
  useSendMessage,
  useThreadMessages,
} from "@/hooks/queries/use-messages";
import {
  avatarColor,
  counterpart,
  messagePreview,
  messageText,
  messageTime,
} from "@/lib/message-display";
import { formatTimeAgo } from "@/lib/time-ago";
import { cn } from "@/lib/utils";
import type { MessageParticipant, MessageThread } from "@/types/message.types";

/** The API's message body limit. */
const MESSAGE_BODY_MAX = 4000;

interface MessagesSearch {
  /** Open this thread first (e.g. from a notification link). */
  thread?: string;
}

export const Route = createFileRoute("/owner/messages")({
  validateSearch: (search: Record<string, unknown>): MessagesSearch =>
    typeof search.thread === "string" && search.thread ? { thread: search.thread } : {},
  component: MessagesPage,
});

function MessagesPage() {
  const { t } = useTranslation();
  const { role } = useAuth();

  if (role !== "OWNER") {
    return (
      <EmptyState title={t("common.accessRestricted")} description={t("messages.restrictedDesc")} />
    );
  }
  return <MessagesInbox />;
}

function ParticipantAvatar({
  person,
  fallbackId,
}: {
  person?: MessageParticipant;
  fallbackId: string;
}) {
  return (
    <Avatar>
      <AvatarFallback
        className={cn("text-sm font-semibold text-white", avatarColor(person?.id ?? fallbackId))}
      >
        {person?.initials ?? "?"}
      </AvatarFallback>
    </Avatar>
  );
}

function MessagesInbox() {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const search = Route.useSearch();
  const threadsQuery = useMessageThreads();
  const [selectedId, setSelectedId] = useState<string | null>(search.thread ?? null);
  const [mobileChatOpen, setMobileChatOpen] = useState(!!search.thread);
  // On a phone the conversation pane is hidden until a thread is picked: do not mount it (it
  // would load messages and mark the thread read behind the list). Until the viewport is measured
  // (`undefined`) it stays unmounted too.
  const isMobile = useMobileState();
  const showConversation = mobileChatOpen || isMobile === false;

  const threads = threadsQuery.data?.data;
  const selected = threads?.find((th) => th.id === selectedId) ?? threads?.[0];

  // A `?thread=` link opens that thread, also when the page is already mounted.
  useEffect(() => {
    if (!search.thread) return;
    setSelectedId(search.thread);
    setMobileChatOpen(true);
  }, [search.thread]);

  // Pin the shown thread: the list is ordered by activity, so a fallback to "the first one" would
  // jump to another thread when a new message reorders it.
  useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  }, [selected, selectedId]);

  let body: ReactNode;
  if (threadsQuery.isError) {
    body = <QueryErrorState onRetry={() => void threadsQuery.refetch()} />;
  } else if (threadsQuery.isPending) {
    body = <InboxSkeleton />;
  } else if (!selected) {
    body = (
      <EmptyState
        icon={MessageSquare}
        title={t("messages.empty")}
        description={t("messages.emptyDesc")}
      />
    );
  } else {
    body = (
      <div className="flex h-[calc(100vh-12rem)] overflow-hidden rounded-lg border bg-card">
        <aside
          className={cn(
            "flex w-full flex-col border-r md:w-[35%]",
            mobileChatOpen ? "hidden md:flex" : "flex",
          )}
        >
          <div className="border-b p-4">
            <h2 className="font-medium">{t("messages.conversations")}</h2>
          </div>
          <ul className="flex-1 divide-y overflow-y-auto">
            {(threads ?? []).map((thread) => (
              <li key={thread.id}>
                <ThreadRow
                  thread={thread}
                  myId={currentUser.id}
                  active={thread.id === selected.id}
                  onSelect={() => {
                    setSelectedId(thread.id);
                    setMobileChatOpen(true);
                  }}
                />
              </li>
            ))}
          </ul>
        </aside>

        <section
          className={cn(
            "flex w-full flex-col md:w-[65%]",
            mobileChatOpen ? "flex" : "hidden md:flex",
          )}
        >
          {showConversation && (
            <ThreadConversation
              key={selected.id}
              thread={selected}
              myId={currentUser.id}
              onBack={() => setMobileChatOpen(false)}
            />
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">{t("messages.title")}</h1>
      {body}
    </div>
  );
}

function ThreadRow({
  thread,
  myId,
  active,
  onSelect,
}: {
  thread: MessageThread;
  myId: string;
  active: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const other = counterpart(thread, myId);
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full items-start gap-3 p-4 text-left transition hover:bg-muted/50",
        active && "bg-muted",
      )}
    >
      <ParticipantAvatar person={other} fallbackId={thread.id} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-medium">{other?.name ?? thread.subject}</p>
          <span className="shrink-0 text-xs text-muted-foreground">
            {formatTimeAgo(thread.last_message_at, t)}
          </span>
        </div>
        <p className="truncate text-xs text-muted-foreground">
          {thread.property?.name ?? thread.subject}
        </p>
        {thread.last_message && (
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {messagePreview(messageText(thread.last_message, t))}
          </p>
        )}
      </div>
      {thread.unread_count > 0 && (
        <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-red-500" />
      )}
    </button>
  );
}

function ThreadConversation({
  thread,
  myId,
  onBack,
}: {
  thread: MessageThread;
  myId: string;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const other = counterpart(thread, myId);
  const messagesQuery = useThreadMessages(thread.id);
  const { mutate: markThreadRead } = useMarkThreadRead();
  const scrollRef = useRef<HTMLDivElement>(null);
  // The `last_message_at` already marked read, so a refetch does not mark the same state twice.
  const markedAt = useRef<string | null>(null);

  const messages = useMemo(
    () => flattenThreadMessages(messagesQuery.data?.pages ?? []),
    [messagesQuery.data],
  );
  const lastMessageId = messages.at(-1)?.id;

  // Opening a thread with unread messages marks it read — again when a new message arrives in it.
  useEffect(() => {
    if (thread.unread_count === 0 || markedAt.current === thread.last_message_at) return;
    markedAt.current = thread.last_message_at;
    // A failed mark is retried on the next change of the thread (or a remount).
    markThreadRead(thread.id, { onError: () => (markedAt.current = null) });
  }, [thread.id, thread.unread_count, thread.last_message_at, markThreadRead]);

  // Stick to the newest message (loading older pages does not change the last id).
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastMessageId]);

  return (
    <>
      <header className="flex items-center gap-3 border-b p-4">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={onBack}
          aria-label={t("common.back")}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <ParticipantAvatar person={other} fallbackId={thread.id} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{other?.name ?? thread.subject}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[other && t(`roles.${other.role}`), thread.property?.name].filter(Boolean).join(" · ")}
          </p>
        </div>
      </header>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-4">
        {messagesQuery.isError ? (
          <QueryErrorState onRetry={() => void messagesQuery.refetch()} />
        ) : messagesQuery.isPending ? (
          <ConversationSkeleton />
        ) : (
          <>
            {messagesQuery.hasNextPage && (
              <div className="flex justify-center">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void messagesQuery.fetchNextPage()}
                  disabled={messagesQuery.isFetchingNextPage}
                >
                  {t("messages.loadOlder")}
                </Button>
              </div>
            )}
            {messages.map((m) => {
              const mine = m.from_user.id === myId;
              return (
                <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div className="max-w-[75%]">
                    <div
                      className={cn(
                        "whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm",
                        mine
                          ? "rounded-br-sm bg-indigo-600 text-white"
                          : "rounded-bl-sm bg-muted text-foreground",
                      )}
                    >
                      {messageText(m, t)}
                    </div>
                    <p
                      className={cn(
                        "mt-1 text-[10px] text-muted-foreground",
                        mine ? "text-right" : "text-left",
                      )}
                    >
                      {messageTime(m.created_at, i18n.language)}
                    </p>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>

      <Composer threadId={thread.id} />
    </>
  );
}

/** The send box — its own component so typing does not re-render the message list. */
function Composer({ threadId }: { threadId: string }) {
  const { t } = useTranslation();
  const sendMessage = useSendMessage();
  const [draft, setDraft] = useState("");

  function submit() {
    const body = draft.trim();
    if (!body || sendMessage.isPending) return;
    sendMessage.mutate(
      { threadId, body },
      {
        onSuccess: () => setDraft(""),
        onError: () => toast.error(t("messages.sendFailed")),
      },
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex items-center gap-2 border-t p-3"
    >
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={t("messages.messagePlaceholder")}
        className="flex-1"
        maxLength={MESSAGE_BODY_MAX}
      />
      <Button
        type="submit"
        size="icon"
        disabled={!draft.trim() || sendMessage.isPending}
        aria-label={t("common.send")}
      >
        <Send className="h-4 w-4" />
      </Button>
    </form>
  );
}

function InboxSkeleton() {
  return (
    <div className="flex h-[calc(100vh-12rem)] overflow-hidden rounded-lg border bg-card">
      <div className="w-full space-y-4 border-r p-4 md:w-[35%]">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden flex-1 p-4 md:block">
        <ConversationSkeleton />
      </div>
    </div>
  );
}

function ConversationSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-9 w-1/2 rounded-2xl" />
      <Skeleton className="ml-auto h-9 w-1/3 rounded-2xl" />
      <Skeleton className="h-9 w-2/5 rounded-2xl" />
    </div>
  );
}

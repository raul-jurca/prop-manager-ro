import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/lib/auth-context";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ArrowLeft, Send } from "lucide-react";

export const Route = createFileRoute("/owner/messages")({
  component: MessagesPage,
});

interface Message {
  id: string;
  fromOwner: boolean;
  text: string;
  time: string;
}

interface Conversation {
  id: string;
  agentName: string;
  agentInitials: string;
  agentColor: string;
  propertyName: string;
  lastMessageTime: string;
  unread: boolean;
  online: boolean;
  lastSeenKey: "online" | "yesterday" | { daysAgo: number };
  messages: Message[];
}

interface MockMessage {
  id: string;
  fromOwner: boolean;
  textKey: string;
  timeKey?: string;
  time?: string;
}

interface MockConversation {
  id: string;
  agentName: string;
  agentInitials: string;
  agentColor: string;
  propertyName: string;
  lastMessageTimeKey: string;
  unread: boolean;
  online: boolean;
  lastSeenKey: "online" | "yesterday" | { daysAgo: number };
  messages: MockMessage[];
}

const INITIAL_MOCK: MockConversation[] = [
  {
    id: "c1",
    agentName: "Maria Ionescu",
    agentInitials: "MI",
    agentColor: "bg-indigo-500",
    propertyName: "Apartament Centru Cluj",
    lastMessageTimeKey: "messages.time.hoursAgo2",
    unread: true,
    online: true,
    lastSeenKey: "online",
    messages: [
      { id: "m1", fromOwner: false, textKey: "messages.mock.c1m1", time: "10:02" },
      { id: "m2", fromOwner: true, textKey: "messages.mock.c1m2", time: "10:15" },
      { id: "m3", fromOwner: false, textKey: "messages.mock.c1m3", time: "10:17" },
      { id: "m4", fromOwner: true, textKey: "messages.mock.c1m4", time: "10:20" },
      { id: "m5", fromOwner: false, textKey: "messages.mock.c1m5", time: "10:21" },
      { id: "m6", fromOwner: true, textKey: "messages.mock.c1m6", time: "10:45" },
      { id: "m7", fromOwner: false, textKey: "messages.mock.c1m7", time: "11:30" },
      { id: "m8", fromOwner: false, textKey: "messages.mock.c1m8", time: "12:05" },
    ],
  },
  {
    id: "c2",
    agentName: "Alexandru Vasile",
    agentInitials: "AV",
    agentColor: "bg-emerald-500",
    propertyName: "Garsonieră Herăstrău",
    lastMessageTimeKey: "messages.time.yesterday",
    unread: false,
    online: false,
    lastSeenKey: "yesterday",
    messages: [
      {
        id: "m1",
        fromOwner: false,
        textKey: "messages.mock.c2m1",
        timeKey: "messages.time.yesterday1810",
      },
      {
        id: "m2",
        fromOwner: true,
        textKey: "messages.mock.c2m2",
        timeKey: "messages.time.yesterday1830",
      },
      {
        id: "m3",
        fromOwner: false,
        textKey: "messages.mock.c2m3",
        timeKey: "messages.time.yesterday1832",
      },
    ],
  },
  {
    id: "c3",
    agentName: "Diana Marin",
    agentInitials: "DM",
    agentColor: "bg-rose-500",
    propertyName: "Vilă Brașov",
    lastMessageTimeKey: "messages.time.daysAgo3",
    unread: false,
    online: false,
    lastSeenKey: { daysAgo: 3 },
    messages: [
      {
        id: "m1",
        fromOwner: false,
        textKey: "messages.mock.c3m1",
        timeKey: "messages.time.monday0900",
      },
      {
        id: "m2",
        fromOwner: true,
        textKey: "messages.mock.c3m2",
        timeKey: "messages.time.monday0930",
      },
      {
        id: "m3",
        fromOwner: false,
        textKey: "messages.mock.c3m3",
        timeKey: "messages.time.monday0932",
      },
    ],
  },
];

interface Message {
  id: string;
  fromOwner: boolean;
  text: string;
  time: string;
}

interface Conversation {
  id: string;
  agentName: string;
  agentInitials: string;
  agentColor: string;
  propertyName: string;
  lastMessageTime: string;
  unread: boolean;
  online: boolean;
  lastSeenKey: "online" | "yesterday" | { daysAgo: number };
  messages: Message[];
}

function MessagesPage() {
  const { t } = useTranslation();
  const { role } = useAuth();
  const initial = useMemo<Conversation[]>(
    () =>
      INITIAL_MOCK.map((c) => ({
        ...c,
        lastMessageTime: t(c.lastMessageTimeKey),
        messages: c.messages.map((m) => ({
          id: m.id,
          fromOwner: m.fromOwner,
          text: t(m.textKey),
          time: m.timeKey ? t(m.timeKey) : (m.time ?? ""),
        })),
      })),
    [t],
  );
  const [conversations, setConversations] = useState<Conversation[]>(initial);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_MOCK[0].id);
  const [draft, setDraft] = useState("");
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Re-translate when language changes (but keep newly added messages as-is)
  useEffect(() => {
    setConversations((prev) =>
      prev.map((c) => {
        const mock = INITIAL_MOCK.find((m) => m.id === c.id);
        if (!mock) return c;
        return {
          ...c,
          lastMessageTime: t(mock.lastMessageTimeKey),
          messages: c.messages.map((msg) => {
            const seed = mock.messages.find((s) => s.id === msg.id);
            if (!seed) return msg;
            return {
              ...msg,
              text: t(seed.textKey),
              time: seed.timeKey ? t(seed.timeKey) : (seed.time ?? msg.time),
            };
          }),
        };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  const selected = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? conversations[0],
    [conversations, selectedId],
  );

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [selected?.messages.length, selectedId]);

  if (role !== "OWNER") {
    return (
      <EmptyState title={t("common.accessRestricted")} description={t("messages.restrictedDesc")} />
    );
  }

  function lastSeenLabel(c: Conversation): string {
    if (c.lastSeenKey === "online") return t("messages.online");
    if (c.lastSeenKey === "yesterday") return t("messages.lastSeenYesterday");
    return t("messages.lastSeenDaysAgo", { count: c.lastSeenKey.daysAgo });
  }

  function selectConversation(id: string) {
    setSelectedId(id);
    setMobileChatOpen(true);
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: false } : c)));
  }

  function sendMessage() {
    const text = draft.trim();
    if (!text) return;
    const now = new Date();
    const time = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === selectedId
          ? {
              ...c,
              lastMessageTime: t("messages.secondsAgo"),
              messages: [...c.messages, { id: `m-${Date.now()}`, fromOwner: true, text, time }],
            }
          : c,
      ),
    );
    setDraft("");
  }

  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">{t("messages.title")}</h1>
      <div className="flex h-[calc(100vh-12rem)] overflow-hidden rounded-lg border bg-card">
        {/* LEFT PANEL */}
        <aside
          className={cn("w-full border-r md:w-[35%]", mobileChatOpen ? "hidden md:block" : "block")}
        >
          <div className="border-b p-4">
            <h2 className="font-medium">{t("messages.conversations")}</h2>
          </div>
          <ul className="divide-y overflow-y-auto">
            {conversations.map((c) => {
              const lastMsg = c.messages[c.messages.length - 1];
              const preview =
                lastMsg.text.length > 60 ? `${lastMsg.text.slice(0, 60)}…` : lastMsg.text;
              const isActive = c.id === selectedId;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => selectConversation(c.id)}
                    className={cn(
                      "flex w-full items-start gap-3 p-4 text-left transition hover:bg-muted/50",
                      isActive && "bg-muted",
                    )}
                  >
                    <div
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white",
                        c.agentColor,
                      )}
                    >
                      {c.agentInitials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium">{c.agentName}</p>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {c.lastMessageTime}
                        </span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{c.propertyName}</p>
                      <p className="mt-1 truncate text-xs text-muted-foreground">{preview}</p>
                    </div>
                    {c.unread && (
                      <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-red-500" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* RIGHT PANEL */}
        <section
          className={cn(
            "flex w-full flex-col md:w-[65%]",
            mobileChatOpen ? "flex" : "hidden md:flex",
          )}
        >
          <header className="flex items-center gap-3 border-b p-4">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={() => setMobileChatOpen(false)}
              aria-label={t("common.back")}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold text-white",
                selected.agentColor,
              )}
            >
              {selected.agentInitials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{selected.agentName}</p>
              <p className="truncate text-xs text-muted-foreground">
                {selected.propertyName} ·{" "}
                <span className={selected.online ? "text-emerald-600" : ""}>
                  {lastSeenLabel(selected)}
                </span>
              </p>
            </div>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-4">
            {selected.messages.map((m) => (
              <div key={m.id} className={cn("flex", m.fromOwner ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[75%]", m.fromOwner ? "items-end" : "items-start")}>
                  <div
                    className={cn(
                      "rounded-2xl px-4 py-2 text-sm",
                      m.fromOwner
                        ? "bg-indigo-600 text-white rounded-br-sm"
                        : "bg-muted text-foreground rounded-bl-sm",
                    )}
                  >
                    {m.text}
                  </div>
                  <p
                    className={cn(
                      "mt-1 text-[10px] text-muted-foreground",
                      m.fromOwner ? "text-right" : "text-left",
                    )}
                  >
                    {m.time}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-2 border-t p-3"
          >
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t("messages.messagePlaceholder")}
              className="flex-1"
            />
            <Button
              type="submit"
              size="icon"
              disabled={!draft.trim()}
              aria-label={t("common.send")}
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </section>
      </div>
    </div>
  );
}

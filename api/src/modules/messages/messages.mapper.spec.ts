import { Role } from "@prisma/client";
import {
  MessageWithSender,
  ThreadWithRelations,
  toMessageParticipant,
  toMessageResponse,
  toThreadSummary,
} from "./messages.mapper";

const at = (iso: string): Date => new Date(iso);
const owner = {
  id: "u-owner",
  firstName: "Owen",
  lastName: " ",
  avatarInitials: "OO",
  role: Role.OWNER,
};
const agent = {
  id: "u-agent",
  firstName: "Aria",
  lastName: "Agent",
  avatarInitials: "AA",
  role: Role.AGENT,
};

function message(overrides: Partial<MessageWithSender> = {}): MessageWithSender {
  return {
    id: "m1",
    organization_id: "org1",
    thread_id: "t1",
    from_user_id: agent.id,
    body: "Hello",
    created_at: at("2026-11-29T10:00:00.000Z"),
    updated_at: at("2026-11-29T10:00:00.000Z"),
    fromUser: agent,
    ...overrides,
  };
}

function thread(overrides: Partial<ThreadWithRelations> = {}): ThreadWithRelations {
  return {
    id: "t1",
    organization_id: "org1",
    property_id: "p1",
    subject: "Apt",
    lastMessageAt: at("2026-11-29T10:00:00.000Z"),
    created_at: at("2026-11-28T09:00:00.000Z"),
    updated_at: at("2026-11-29T10:00:00.000Z"),
    property: { id: "p1", name: "Apt" },
    participants: [{ user: owner }, { user: agent }],
    messages: [message()],
    ...overrides,
  };
}

describe("messages mapper", () => {
  it("maps a participant with a trimmed full name", () => {
    expect(toMessageParticipant(owner)).toEqual({
      id: "u-owner",
      name: "Owen",
      initials: "OO",
      role: "OWNER",
    });
  });

  it("maps a message with its sender and ISO time", () => {
    expect(toMessageResponse(message())).toEqual({
      id: "m1",
      thread_id: "t1",
      from_user: { id: "u-agent", name: "Aria Agent", initials: "AA", role: "AGENT" },
      body: "Hello",
      created_at: "2026-11-29T10:00:00.000Z",
    });
  });

  it("maps a thread summary with participants, last message and unread count", () => {
    const summary = toThreadSummary(thread(), 2);
    expect(summary).toMatchObject({
      id: "t1",
      subject: "Apt",
      property: { id: "p1", name: "Apt" },
      last_message_at: "2026-11-29T10:00:00.000Z",
      created_at: "2026-11-28T09:00:00.000Z",
      unread_count: 2,
    });
    expect(summary.participants.map((p) => p.id)).toEqual(["u-owner", "u-agent"]);
    expect(summary.last_message?.id).toBe("m1");
  });

  it("maps an empty thread without a property to nulls", () => {
    const summary = toThreadSummary(thread({ property: null, messages: [] }), 0);
    expect(summary.property).toBeNull();
    expect(summary.last_message).toBeNull();
  });
});

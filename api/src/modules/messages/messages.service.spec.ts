import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Role } from "@prisma/client";
import { plainToInstance } from "class-transformer";
import { AccessTokenPayload } from "../auth/auth.types";
import { RealtimeService } from "../realtime/realtime.service";
import { MessagesQueryDto } from "./dto/messages-query.dto";
import { ThreadsQueryDto } from "./dto/threads-query.dto";
import { MessageWithSender, ParticipantUser, ThreadWithRelations } from "./messages.mapper";
import { MessagesRepository } from "./messages.repository";
import { MessagesService } from "./messages.service";

const at = (iso: string): Date => new Date(iso);

function user(role: Role, sub: string): AccessTokenPayload {
  return {
    sub,
    email: "a@b.ro",
    role,
    organization_id: "org1",
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

function person(id: string, role: Role): ParticipantUser {
  return { id, firstName: id, lastName: "", avatarInitials: "XX", role };
}

function message(from = "agent"): MessageWithSender {
  return {
    id: "m1",
    organization_id: "org1",
    thread_id: "t1",
    from_user_id: from,
    body: "Hi",
    created_at: at("2026-11-29T10:00:00.000Z"),
    updated_at: at("2026-11-29T10:00:00.000Z"),
    fromUser: person(from, Role.AGENT),
  };
}

function thread(id = "t1"): ThreadWithRelations {
  return {
    id,
    organization_id: "org1",
    property_id: "p1",
    subject: "Apt",
    lastMessageAt: at("2026-11-29T10:00:00.000Z"),
    created_at: at("2026-11-29T09:00:00.000Z"),
    updated_at: at("2026-11-29T10:00:00.000Z"),
    property: { id: "p1", name: "Apt" },
    participants: [{ user: person("owner", Role.OWNER) }, { user: person("agent", Role.AGENT) }],
    messages: [message()],
  };
}

const property = { id: "p1", name: "Apt", owner_id: "owner" };
const owner = user(Role.OWNER, "owner");
const agent = user(Role.AGENT, "agent");

describe("MessagesService", () => {
  const repo = {
    findThreadsPage: jest.fn(),
    findThreadForUser: jest.fn(),
    findParticipantIds: jest.fn(),
    countUnreadByThread: jest.fn(),
    countUnreadThreads: jest.fn(),
    findMessagesPage: jest.fn(),
    findProperty: jest.fn(),
    findOrgUser: jest.fn(),
    isAgentOfProperty: jest.fn(),
    findLatestListingAgentId: jest.fn(),
    startThread: jest.fn(),
    sendMessage: jest.fn(),
    markRead: jest.fn(),
  };
  const emitMessageNew = jest.fn();
  const emitMessageRead = jest.fn();
  let service: MessagesService;

  beforeEach(() => {
    jest.resetAllMocks();
    repo.countUnreadByThread.mockResolvedValue(new Map());
    repo.findThreadForUser.mockResolvedValue(thread());
    repo.findParticipantIds.mockResolvedValue(["owner", "agent"]);
    service = new MessagesService(
      repo as unknown as MessagesRepository,
      { emitMessageNew, emitMessageRead } as unknown as RealtimeService,
    );
  });

  it("rejects SYSTEM_ADMINISTRATOR (no organization) with 403 on every route", async () => {
    const sysadmin = { ...user(Role.SYSTEM_ADMINISTRATOR, "sys"), organization_id: null };
    const calls: Array<() => Promise<unknown>> = [
      () => service.listThreads(sysadmin, plainToInstance(ThreadsQueryDto, {})),
      () => service.getThread(sysadmin, "t1"),
      () => service.startThread(sysadmin, { propertyId: "p1", body: "Hi" }),
      () => service.listMessages(sysadmin, "t1", plainToInstance(MessagesQueryDto, {})),
      () => service.sendMessage(sysadmin, "t1", { body: "Hi" }),
      () => service.markRead(sysadmin, "t1"),
    ];
    for (const call of calls) {
      await expect(call()).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(repo.findThreadForUser).not.toHaveBeenCalled();
    expect(repo.findProperty).not.toHaveBeenCalled();
  });

  describe("reads", () => {
    it("lists the caller's threads with per-thread unread counts and meta.unread", async () => {
      repo.findThreadsPage.mockResolvedValue([[thread("t1"), thread("t2")], 12]);
      repo.countUnreadThreads.mockResolvedValue(3);
      repo.countUnreadByThread.mockResolvedValue(new Map([["t2", 4]]));
      const query = plainToInstance(ThreadsQueryDto, { propertyId: "p1", page: "2", limit: "2" });

      const page = await service.listThreads(owner, query);

      expect(repo.findThreadsPage).toHaveBeenCalledWith(
        { userId: "owner", propertyId: "p1" },
        2,
        2,
      );
      expect(repo.countUnreadThreads).toHaveBeenCalledWith("org1", "owner");
      expect(repo.countUnreadByThread).toHaveBeenCalledWith("org1", "owner", ["t1", "t2"]);
      expect(page.data.map((t) => t.unread_count)).toEqual([0, 4]);
      expect(page.meta).toEqual({ total: 12, page: 2, limit: 2, unread: 3 });
    });

    it("gets a thread only for a participant (404 otherwise)", async () => {
      repo.countUnreadByThread.mockResolvedValue(new Map([["t1", 1]]));
      expect(await service.getThread(owner, "t1")).toMatchObject({
        id: "t1",
        unread_count: 1,
      });
      expect(repo.findThreadForUser).toHaveBeenCalledWith("t1", "owner");

      repo.findThreadForUser.mockResolvedValue(null);
      await expect(service.getThread(owner, "t1")).rejects.toBeInstanceOf(NotFoundException);
    });

    it("pages messages newest first for participants only", async () => {
      repo.findMessagesPage.mockResolvedValue([[message()], 7]);
      const page = await service.listMessages(
        owner,
        "t1",
        plainToInstance(MessagesQueryDto, { page: "2", limit: "5" }),
      );
      expect(repo.findMessagesPage).toHaveBeenCalledWith("t1", 5, 5);
      expect(page.meta).toEqual({ total: 7, page: 2, limit: 5 });
      expect(repo.findParticipantIds).toHaveBeenCalledWith("t1", "owner");

      repo.findParticipantIds.mockResolvedValue(null);
      await expect(
        service.listMessages(owner, "t1", plainToInstance(MessagesQueryDto, {})),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.findMessagesPage).toHaveBeenCalledTimes(1);
    });
  });

  describe("startThread", () => {
    beforeEach(() => {
      repo.findProperty.mockResolvedValue(property);
      repo.findOrgUser.mockResolvedValue({ id: "owner", role: Role.OWNER, status: "ACTIVE" });
      repo.startThread.mockResolvedValue({ threadId: "t1", message: message("agent") });
    });

    it("defaults an AGENT's recipient to the property owner and the subject to its name", async () => {
      const summary = await service.startThread(agent, { propertyId: "p1", body: "Hi" });

      expect(repo.startThread).toHaveBeenCalledWith("org1", {
        propertyId: "p1",
        subject: "Apt",
        senderId: "agent",
        recipientId: "owner",
        body: "Hi",
      });
      expect(summary.id).toBe("t1");
      expect(emitMessageNew).toHaveBeenCalledWith(["owner", "agent"], {
        threadId: "t1",
        message: expect.objectContaining({ id: "m1" }) as unknown,
      });
    });

    it("defaults an OWNER's recipient to the latest listing's agent", async () => {
      repo.findLatestListingAgentId.mockResolvedValue("agent");
      await service.startThread(owner, { propertyId: "p1", body: "Hi", subject: "Keys" });
      expect(repo.findLatestListingAgentId).toHaveBeenCalledWith("p1");
      expect(repo.startThread).toHaveBeenCalledWith(
        "org1",
        expect.objectContaining({ senderId: "owner", recipientId: "agent", subject: "Keys" }),
      );
    });

    it("answers 422 NO_RECIPIENT for an owner who is not ACTIVE", async () => {
      repo.findOrgUser.mockResolvedValue({ id: "owner", role: Role.OWNER, status: "REMOVED" });
      await expect(
        service.startThread(agent, { propertyId: "p1", body: "Hi" }),
      ).rejects.toMatchObject({ response: { code: "NO_RECIPIENT" } });
      expect(repo.findOrgUser).toHaveBeenCalledWith("org1", "owner");
      expect(repo.startThread).not.toHaveBeenCalled();
    });

    it("answers 422 NO_RECIPIENT when there is nobody (or only the caller)", async () => {
      repo.findLatestListingAgentId.mockResolvedValue(null);
      await expect(
        service.startThread(owner, { propertyId: "p1", body: "Hi" }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);

      const ownerAsOther = user(Role.ORG_ADMIN, "owner");
      await expect(
        service.startThread(ownerAsOther, { propertyId: "p1", body: "Hi" }),
      ).rejects.toMatchObject({ response: { code: "NO_RECIPIENT" } });
      expect(repo.startThread).not.toHaveBeenCalled();
    });

    it("404s an unknown property and another owner's property", async () => {
      repo.findProperty.mockResolvedValueOnce(null);
      await expect(
        service.startThread(agent, { propertyId: "nope", body: "Hi" }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.startThread(user(Role.OWNER, "owner2"), { propertyId: "p1", body: "Hi" }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.startThread).not.toHaveBeenCalled();
    });

    it.each<[string, { id: string; role: Role; status: string } | null, boolean]>([
      ["the owner", { id: "owner", role: Role.OWNER, status: "ACTIVE" }, false],
      ["an assigned agent", { id: "a2", role: Role.AGENT, status: "ACTIVE" }, true],
      ["an org admin", { id: "adm", role: Role.ORG_ADMIN, status: "ACTIVE" }, false],
      [
        "a publishing manager",
        { id: "pm", role: Role.PUBLISHING_MANAGER, status: "ACTIVE" },
        false,
      ],
    ])("accepts %s as explicit recipient", async (_label, recipient, assigned) => {
      repo.findOrgUser.mockResolvedValue(recipient);
      repo.isAgentOfProperty.mockResolvedValue(assigned);
      await service.startThread(agent, {
        propertyId: "p1",
        recipientId: recipient?.id,
        body: "Hi",
      });
      expect(repo.findOrgUser).toHaveBeenCalledWith("org1", recipient?.id);
      expect(repo.startThread).toHaveBeenCalledWith(
        "org1",
        expect.objectContaining({ recipientId: recipient?.id }),
      );
    });

    it.each<[string, string, { id: string; role: Role; status: string } | null]>([
      ["an unrelated agent", "a3", { id: "a3", role: Role.AGENT, status: "ACTIVE" }],
      ["a user of another org", "x", null],
      ["an inactive admin", "adm", { id: "adm", role: Role.ORG_ADMIN, status: "INACTIVE" }],
      ["the caller", "agent", { id: "agent", role: Role.AGENT, status: "ACTIVE" }],
    ])("rejects %s as explicit recipient with 400", async (_label, recipientId, recipient) => {
      repo.findOrgUser.mockResolvedValue(recipient);
      repo.isAgentOfProperty.mockResolvedValue(false);
      const error = await service
        .startThread(agent, { propertyId: "p1", recipientId, body: "Hi" })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        code: "VALIDATION_ERROR",
        errors: [{ field: "recipientId" }],
      });
      expect(repo.startThread).not.toHaveBeenCalled();
    });

    it("does not emit when the write fails", async () => {
      repo.startThread.mockRejectedValue(new Error("db down"));
      await expect(service.startThread(agent, { propertyId: "p1", body: "Hi" })).rejects.toThrow(
        "db down",
      );
      expect(emitMessageNew).not.toHaveBeenCalled();
    });
  });

  describe("sendMessage / markRead", () => {
    it("sends as a participant and emits message:new to every participant", async () => {
      repo.sendMessage.mockResolvedValue(message("owner"));
      const sent = await service.sendMessage(owner, "t1", { body: "Reply" });
      expect(repo.sendMessage).toHaveBeenCalledWith("org1", "t1", "owner", "Reply");
      expect(sent.from_user.id).toBe("owner");
      expect(emitMessageNew).toHaveBeenCalledWith(["owner", "agent"], {
        threadId: "t1",
        message: sent,
      });
    });

    it("404s a non-participant and emits nothing", async () => {
      repo.findParticipantIds.mockResolvedValue(null);
      await expect(
        service.sendMessage(user(Role.ORG_ADMIN, "adm"), "t1", { body: "x" }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.sendMessage).not.toHaveBeenCalled();
      expect(emitMessageNew).not.toHaveBeenCalled();
    });

    it("marks read and emits message:read to the caller only", async () => {
      const readAt = at("2026-11-29T11:00:00.000Z");
      repo.markRead.mockResolvedValue(readAt);
      const read = await service.markRead(owner, "t1");
      expect(repo.markRead).toHaveBeenCalledWith("org1", "t1", "owner", expect.any(Date));
      expect(read).toEqual({ threadId: "t1", lastReadAt: readAt.toISOString() });
      expect(emitMessageRead).toHaveBeenCalledWith("owner", {
        threadId: "t1",
        userId: "owner",
        lastReadAt: readAt.toISOString(),
      });
    });

    it("404s mark read for a non-participant", async () => {
      repo.markRead.mockResolvedValue(null);
      await expect(service.markRead(owner, "t9")).rejects.toBeInstanceOf(NotFoundException);
      expect(emitMessageRead).not.toHaveBeenCalled();
    });
  });
});

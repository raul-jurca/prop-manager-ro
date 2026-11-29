import { Injectable } from "@nestjs/common";
import { Prisma, Role, UserStatus } from "@prisma/client";
import { lockTenantProperty } from "../../prisma/lock-tenant-property";
import { PrismaService } from "../../prisma/prisma.service";
import {
  MESSAGE_INCLUDE,
  MessageWithSender,
  THREAD_INCLUDE,
  ThreadWithRelations,
} from "./messages.mapper";

export interface ThreadFilter {
  userId: string;
  propertyId?: string;
}

export interface PropertyRef {
  id: string;
  name: string;
  owner_id: string;
}

export interface UserRef {
  id: string;
  role: Role;
  status: UserStatus;
}

export interface StartThreadInput {
  propertyId: string;
  subject: string;
  senderId: string;
  recipientId: string;
  body: string;
}

/**
 * Messages of the caller's threads in the org that are unread by `userId`: from someone else and
 * newer than the caller's `lastReadAt`. Shared FROM/WHERE of the raw unread counts (raw SQL, so
 * `organization_id` is passed explicitly — the participant table is not tenant scoped).
 */
function unreadMessagesSql(organizationId: string, userId: string): Prisma.Sql {
  return Prisma.sql`
    FROM "Message" m
    JOIN "MessageThreadParticipant" p ON p.thread_id = m.thread_id AND p.user_id = ${userId}
    WHERE m.organization_id = ${organizationId}
      AND m.from_user_id <> ${userId}
      AND (p."lastReadAt" IS NULL OR m.created_at > p."lastReadAt")`;
}

/** Threads of the caller (tenant filter added by the client). */
export function threadWhere(filter: ThreadFilter): Prisma.MessageThreadWhereInput {
  const where: Prisma.MessageThreadWhereInput = {
    participants: { some: { user_id: filter.userId } },
  };
  if (filter.propertyId) where.property_id = filter.propertyId;
  return where;
}

/**
 * All Prisma access for message threads. `MessageThread` / `Message` reads go through the tenant
 * client; `MessageThreadParticipant` is not tenant scoped, so participant queries always go
 * through a thread filtered by `organization_id`. Writes run in `$transaction`s on the base
 * client (the tenant extension does not reach `tx`) and pass `organization_id` explicitly.
 */
@Injectable()
export class MessagesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findThreadsPage(
    filter: ThreadFilter,
    skip: number,
    take: number,
  ): Promise<[ThreadWithRelations[], number]> {
    const where = threadWhere(filter);
    return Promise.all([
      this.prisma.tenant.messageThread.findMany({
        where,
        include: THREAD_INCLUDE,
        orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
        skip,
        take,
      }),
      this.prisma.tenant.messageThread.count({ where }),
    ]);
  }

  /** The thread when `userId` is one of its participants (else null). */
  findThreadForUser(id: string, userId: string): Promise<ThreadWithRelations | null> {
    return this.prisma.tenant.messageThread.findFirst({
      where: { id, participants: { some: { user_id: userId } } },
      include: THREAD_INCLUDE,
    });
  }

  /**
   * User ids of the thread's participants when `userId` is one of them (else null) — the cheap
   * access check for routes that do not return the thread itself.
   */
  async findParticipantIds(threadId: string, userId: string): Promise<string[] | null> {
    const thread = await this.prisma.tenant.messageThread.findFirst({
      where: { id: threadId, participants: { some: { user_id: userId } } },
      select: { participants: { select: { user_id: true } } },
    });
    return thread ? thread.participants.map((p) => p.user_id) : null;
  }

  /** Per-thread unread counts for `userId`; threads with nothing unread are absent. */
  async countUnreadByThread(
    organizationId: string,
    userId: string,
    threadIds: string[],
  ): Promise<Map<string, number>> {
    if (threadIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<Array<{ thread_id: string; unread: number }>>`
      SELECT m.thread_id, COUNT(*)::int AS unread
      ${unreadMessagesSql(organizationId, userId)}
        AND m.thread_id IN (${Prisma.join(threadIds)})
      GROUP BY m.thread_id`;
    return new Map(rows.map((r) => [r.thread_id, r.unread]));
  }

  /** Number of the caller's threads (in the org) with at least one unread message. */
  async countUnreadThreads(organizationId: string, userId: string): Promise<number> {
    const [row] = await this.prisma.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(DISTINCT m.thread_id)::int AS count
      ${unreadMessagesSql(organizationId, userId)}`;
    return row?.count ?? 0;
  }

  /** Messages of a thread, newest first. */
  findMessagesPage(
    threadId: string,
    skip: number,
    take: number,
  ): Promise<[MessageWithSender[], number]> {
    const where: Prisma.MessageWhereInput = { thread_id: threadId };
    return Promise.all([
      this.prisma.tenant.message.findMany({
        where,
        include: MESSAGE_INCLUDE,
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        skip,
        take,
      }),
      this.prisma.tenant.message.count({ where }),
    ]);
  }

  findProperty(id: string): Promise<PropertyRef | null> {
    return this.prisma.tenant.property.findFirst({
      where: { id },
      select: { id: true, name: true, owner_id: true },
    });
  }

  /** A user of the organization (User is not tenant scoped: the org is checked explicitly). */
  findOrgUser(organizationId: string, id: string): Promise<UserRef | null> {
    return this.prisma.user.findFirst({
      where: { id, organization_id: organizationId },
      select: { id: true, role: true, status: true },
    });
  }

  /** True when `userId` is the assigned agent of a listing of the property. */
  async isAgentOfProperty(propertyId: string, userId: string): Promise<boolean> {
    const count = await this.prisma.tenant.listing.count({
      where: { property_id: propertyId, assigned_agent_id: userId },
    });
    return count > 0;
  }

  /** ACTIVE assigned agent of the property's most recently updated listing that has one. */
  async findLatestListingAgentId(propertyId: string): Promise<string | null> {
    const listing = await this.prisma.tenant.listing.findFirst({
      where: { property_id: propertyId, assignedAgent: { status: UserStatus.ACTIVE } },
      orderBy: [{ updated_at: "desc" }, { id: "desc" }],
      select: { assigned_agent_id: true },
    });
    return listing?.assigned_agent_id ?? null;
  }

  /**
   * Finds the property's thread whose participants are exactly {sender, recipient} — or creates
   * it with both participants — and appends `body`, in one transaction. The property row is
   * locked `FOR UPDATE` first, so two concurrent starts for the same pair cannot both create a
   * thread. Returns null when the property is not in the organization.
   */
  startThread(
    organizationId: string,
    input: StartThreadInput,
  ): Promise<{ threadId: string; message: MessageWithSender } | null> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockTenantProperty(tx, organizationId, input.propertyId))) return null;

      const pair = [input.senderId, input.recipientId];
      const existing = await tx.messageThread.findFirst({
        where: {
          organization_id: organizationId,
          property_id: input.propertyId,
          participants: { every: { user_id: { in: pair } } },
          AND: pair.map((user_id) => ({ participants: { some: { user_id } } })),
        },
        orderBy: { created_at: "asc" },
        select: { id: true },
      });
      const threadId =
        existing?.id ??
        (
          await tx.messageThread.create({
            data: {
              organization_id: organizationId,
              property_id: input.propertyId,
              subject: input.subject,
              participants: { create: pair.map((user_id) => ({ user_id })) },
            },
            select: { id: true },
          })
        ).id;
      const message = await this.append(tx, organizationId, threadId, input.senderId, input.body);
      return { threadId, message };
    });
  }

  /** Appends a message; bumps the thread's `lastMessageAt` and the sender's `lastReadAt`. */
  sendMessage(
    organizationId: string,
    threadId: string,
    senderId: string,
    body: string,
  ): Promise<MessageWithSender> {
    return this.prisma.$transaction((tx) =>
      this.append(tx, organizationId, threadId, senderId, body),
    );
  }

  /**
   * Sets the caller's `lastReadAt` to max(`now`, newest message `created_at`) so a message
   * stamped slightly in the future never stays unread. Null when the caller is not a
   * participant of the tenant's thread.
   */
  async markRead(
    organizationId: string,
    threadId: string,
    userId: string,
    now: Date,
  ): Promise<Date | null> {
    const newest = await this.prisma.tenant.message.findFirst({
      where: { thread_id: threadId },
      orderBy: { created_at: "desc" },
      select: { created_at: true },
    });
    const lastReadAt = newest && newest.created_at > now ? newest.created_at : now;
    const { count } = await this.prisma.messageThreadParticipant.updateMany({
      where: { thread_id: threadId, user_id: userId, thread: { organization_id: organizationId } },
      data: { lastReadAt },
    });
    return count === 0 ? null : lastReadAt;
  }

  private async append(
    tx: Prisma.TransactionClient,
    organizationId: string,
    threadId: string,
    senderId: string,
    body: string,
  ): Promise<MessageWithSender> {
    const message = await tx.message.create({
      data: { organization_id: organizationId, thread_id: threadId, from_user_id: senderId, body },
      include: MESSAGE_INCLUDE,
    });
    // Only ever move forward: a concurrent send that committed first may already be newer.
    await tx.messageThread.updateMany({
      where: {
        id: threadId,
        organization_id: organizationId,
        lastMessageAt: { lt: message.created_at },
      },
      data: { lastMessageAt: message.created_at },
    });
    await tx.messageThreadParticipant.updateMany({
      where: {
        thread_id: threadId,
        user_id: senderId,
        OR: [{ lastReadAt: null }, { lastReadAt: { lt: message.created_at } }],
      },
      data: { lastReadAt: message.created_at },
    });
    return message;
  }
}

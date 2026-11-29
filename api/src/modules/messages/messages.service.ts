import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Role, UserStatus } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { RealtimeService } from "../realtime/realtime.service";
import { MessagesQueryDto } from "./dto/messages-query.dto";
import { SendMessageDto } from "./dto/send-message.dto";
import { StartThreadDto } from "./dto/start-thread.dto";
import { ThreadsQueryDto } from "./dto/threads-query.dto";
import {
  MessageResponse,
  MessageWithSender,
  ThreadSummary,
  ThreadWithRelations,
  toMessageResponse,
  toThreadSummary,
} from "./messages.mapper";
import { MessagesRepository, PropertyRef } from "./messages.repository";

export interface ThreadsPage {
  data: ThreadSummary[];
  /** `unread` = the caller's threads with unread messages, regardless of filters / paging. */
  meta: { total: number; page: number; limit: number; unread: number };
}

export interface MessagesPage {
  data: MessageResponse[];
  meta: { total: number; page: number; limit: number };
}

export interface ThreadRead {
  threadId: string;
  lastReadAt: string;
}

/** Org staff an explicit recipient may always be, whatever the property. */
const STAFF_RECIPIENT_ROLES: ReadonlySet<Role> = new Set([Role.ORG_ADMIN, Role.PUBLISHING_MANAGER]);

/**
 * The caller's own organization. Messaging always runs in the JWT's org; a SYSTEM_ADMINISTRATOR
 * (who passes RolesGuard for every route and has no organization) gets 403 — even with
 * `?organizationId=`, so a sysadmin can never join another tenant's threads.
 */
function memberOrganization(user: AccessTokenPayload): string {
  if (user.role === Role.SYSTEM_ADMINISTRATOR || !user.organization_id) {
    throw new ForbiddenException({
      code: "FORBIDDEN",
      message: "Messaging is only available to organization members.",
    });
  }
  return user.organization_id;
}

function threadNotFound(): NotFoundException {
  return new NotFoundException({ code: "NOT_FOUND", message: "Thread not found." });
}

function propertyNotFound(): NotFoundException {
  return new NotFoundException({ code: "NOT_FOUND", message: "Property not found." });
}

function invalidRecipient(): BadRequestException {
  return new BadRequestException({
    code: "VALIDATION_ERROR",
    message: "The recipient cannot receive messages about this property.",
    errors: [
      {
        field: "recipientId",
        message: "must be an active user of the organization related to the property",
      },
    ],
  });
}

/**
 * Two-party, per-property message threads of the caller's organization (always the JWT's
 * `organization_id`; SYSTEM_ADMINISTRATOR → 403). A thread is visible only to its participants — everyone else, org admins included,
 * gets 404. Every send emits `message:new` to all participants after the commit; marking read
 * emits `message:read` to the reader.
 */
@Injectable()
export class MessagesService {
  constructor(
    private readonly repo: MessagesRepository,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async listThreads(user: AccessTokenPayload, query: ThreadsQueryDto): Promise<ThreadsPage> {
    const organizationId = memberOrganization(user);
    const [[threads, total], unread] = await Promise.all([
      this.repo.findThreadsPage(
        { userId: user.sub, propertyId: query.propertyId },
        query.skip,
        query.limitValue,
      ),
      this.repo.countUnreadThreads(organizationId, user.sub),
    ]);
    const counts = await this.repo.countUnreadByThread(
      organizationId,
      user.sub,
      threads.map((t) => t.id),
    );
    return {
      data: threads.map((t) => toThreadSummary(t, counts.get(t.id) ?? 0)),
      meta: { total, page: query.pageValue, limit: query.limitValue, unread },
    };
  }

  async getThread(user: AccessTokenPayload, id: string): Promise<ThreadSummary> {
    const organizationId = memberOrganization(user);
    // The unread query joins on the caller's participation, so it can run alongside the read.
    const [thread, counts] = await Promise.all([
      this.threadOf(user, id),
      this.repo.countUnreadByThread(organizationId, user.sub, [id]),
    ]);
    return toThreadSummary(thread, counts.get(id) ?? 0);
  }

  /**
   * Finds or creates the property thread between the caller and the recipient and appends
   * `body`. An OWNER may only start threads on their own properties (404 otherwise).
   */
  async startThread(user: AccessTokenPayload, dto: StartThreadDto): Promise<ThreadSummary> {
    const organizationId = memberOrganization(user);
    const property = await this.repo.findProperty(dto.propertyId);
    if (!property || (user.role === Role.OWNER && property.owner_id !== user.sub)) {
      throw propertyNotFound();
    }
    const recipientId = dto.recipientId
      ? await this.assertRecipient(organizationId, user, property, dto.recipientId)
      : await this.defaultRecipient(organizationId, user, property);

    const started = await this.repo.startThread(organizationId, {
      propertyId: property.id,
      subject: dto.subject ?? property.name,
      senderId: user.sub,
      recipientId,
      body: dto.body,
    });
    if (!started) {
      throw propertyNotFound();
    }
    const thread = await this.threadOf(user, started.threadId);
    this.emitNew(
      thread.id,
      thread.participants.map((p) => p.user.id),
      started.message,
    );
    // Sending set the caller's lastReadAt to this message, so nothing is unread for them.
    return toThreadSummary(thread, 0);
  }

  async listMessages(
    user: AccessTokenPayload,
    threadId: string,
    query: MessagesQueryDto,
  ): Promise<MessagesPage> {
    memberOrganization(user);
    await this.participantsOf(user, threadId);
    const [rows, total] = await this.repo.findMessagesPage(threadId, query.skip, query.limitValue);
    return {
      data: rows.map(toMessageResponse),
      meta: { total, page: query.pageValue, limit: query.limitValue },
    };
  }

  async sendMessage(
    user: AccessTokenPayload,
    threadId: string,
    dto: SendMessageDto,
  ): Promise<MessageResponse> {
    const organizationId = memberOrganization(user);
    const participantIds = await this.participantsOf(user, threadId);
    const message = await this.repo.sendMessage(organizationId, threadId, user.sub, dto.body);
    this.emitNew(threadId, participantIds, message);
    return toMessageResponse(message);
  }

  async markRead(user: AccessTokenPayload, threadId: string): Promise<ThreadRead> {
    const organizationId = memberOrganization(user);
    const lastReadAt = await this.repo.markRead(organizationId, threadId, user.sub, new Date());
    if (!lastReadAt) {
      throw threadNotFound();
    }
    const read = { threadId, lastReadAt: lastReadAt.toISOString() };
    this.realtime?.emitMessageRead(user.sub, { ...read, userId: user.sub });
    return read;
  }

  /** The thread when the caller is a participant; 404 otherwise (incl. other orgs). */
  private async threadOf(user: AccessTokenPayload, id: string): Promise<ThreadWithRelations> {
    const thread = await this.repo.findThreadForUser(id, user.sub);
    if (!thread) {
      throw threadNotFound();
    }
    return thread;
  }

  /** Participant ids of a thread the caller takes part in; 404 otherwise. */
  private async participantsOf(user: AccessTokenPayload, threadId: string): Promise<string[]> {
    const ids = await this.repo.findParticipantIds(threadId, user.sub);
    if (!ids) {
      throw threadNotFound();
    }
    return ids;
  }

  /**
   * An explicit recipient must be an ACTIVE user of the org other than the caller, related to
   * the property: its owner, the assigned agent of one of its listings, or org staff
   * (ORG_ADMIN / PUBLISHING_MANAGER). Anything else → 400 (field `recipientId`).
   */
  private async assertRecipient(
    organizationId: string,
    caller: AccessTokenPayload,
    property: PropertyRef,
    recipientId: string,
  ): Promise<string> {
    if (recipientId === caller.sub) {
      throw invalidRecipient();
    }
    const recipient = await this.repo.findOrgUser(organizationId, recipientId);
    if (!recipient || recipient.status !== UserStatus.ACTIVE) {
      throw invalidRecipient();
    }
    const related =
      recipient.id === property.owner_id ||
      STAFF_RECIPIENT_ROLES.has(recipient.role) ||
      (await this.repo.isAgentOfProperty(property.id, recipient.id));
    if (!related) {
      throw invalidRecipient();
    }
    return recipient.id;
  }

  /**
   * Without `recipientId`: an OWNER writes to the assigned agent of the property's most
   * recently updated listing with an ACTIVE agent, anyone else to the property owner if ACTIVE.
   * Nobody (or only the caller) → 422 `NO_RECIPIENT`.
   */
  private async defaultRecipient(
    organizationId: string,
    caller: AccessTokenPayload,
    property: PropertyRef,
  ): Promise<string> {
    const recipientId =
      caller.role === Role.OWNER
        ? await this.repo.findLatestListingAgentId(property.id)
        : await this.activeOwnerId(organizationId, property);
    if (!recipientId || recipientId === caller.sub) {
      throw new UnprocessableEntityException({
        code: "NO_RECIPIENT",
        message: "Nobody can receive messages about this property yet.",
      });
    }
    return recipientId;
  }

  private async activeOwnerId(
    organizationId: string,
    property: PropertyRef,
  ): Promise<string | null> {
    const owner = await this.repo.findOrgUser(organizationId, property.owner_id);
    return owner?.status === UserStatus.ACTIVE ? owner.id : null;
  }

  private emitNew(threadId: string, participantIds: string[], message: MessageWithSender): void {
    this.realtime?.emitMessageNew(participantIds, {
      threadId,
      message: toMessageResponse(message),
    });
  }
}

import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { MessagesQueryDto } from "./dto/messages-query.dto";
import { SendMessageDto } from "./dto/send-message.dto";
import { StartThreadDto } from "./dto/start-thread.dto";
import { ThreadsQueryDto } from "./dto/threads-query.dto";
import { MessageResponse, ThreadSummary } from "./messages.mapper";
import { MessagesPage, MessagesService, ThreadRead, ThreadsPage } from "./messages.service";

/** Org members who message each other. SYSTEM_ADMINISTRATOR passes RolesGuard but the service answers 403. */
const MESSAGE_ROLES = [Role.ORG_ADMIN, Role.PUBLISHING_MANAGER, Role.AGENT, Role.OWNER] as const;

/**
 * `/api/messages` — the caller's two-party property threads. Every route answers 404 for a
 * thread the caller does not participate in. Handlers return their own `{ data }` envelope;
 * the AuditInterceptor reads `data.id` (thread start, send) or the `:id` route (mark read).
 */
@Controller("messages/threads")
@Roles(...MESSAGE_ROLES)
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  @CheckAbilities({ action: "read", subject: "MessageThread" })
  listThreads(
    @CurrentUser() user: AccessTokenPayload,
    @Query() query: ThreadsQueryDto,
  ): Promise<ThreadsPage> {
    return this.messages.listThreads(user, query);
  }

  @Post()
  @CheckAbilities({ action: "create", subject: "MessageThread" })
  @Audit({ action: "message.thread_start", entity: "MessageThread", enveloped: true })
  async startThread(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: StartThreadDto,
  ): Promise<{ data: ThreadSummary }> {
    return { data: await this.messages.startThread(user, dto) };
  }

  @Get(":id")
  @CheckAbilities({ action: "read", subject: "MessageThread" })
  async getThread(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
  ): Promise<{ data: ThreadSummary }> {
    return { data: await this.messages.getThread(user, id) };
  }

  @Get(":id/messages")
  @CheckAbilities({ action: "read", subject: "MessageThread" })
  listMessages(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
    @Query() query: MessagesQueryDto,
  ): Promise<MessagesPage> {
    return this.messages.listMessages(user, id, query);
  }

  @Post(":id/messages")
  @CheckAbilities({ action: "update", subject: "MessageThread" })
  @Audit({ action: "message.send", entity: "Message", enveloped: true })
  async sendMessage(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
    @Body() dto: SendMessageDto,
  ): Promise<{ data: MessageResponse }> {
    return { data: await this.messages.sendMessage(user, id, dto) };
  }

  @Post(":id/read")
  @HttpCode(200)
  @CheckAbilities({ action: "update", subject: "MessageThread" })
  @Audit({ action: "message.mark_read", entity: "MessageThread" })
  async markRead(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
  ): Promise<{ data: ThreadRead }> {
    return { data: await this.messages.markRead(user, id) };
  }
}

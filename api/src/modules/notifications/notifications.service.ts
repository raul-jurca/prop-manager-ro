import { Injectable, NotFoundException, Optional } from "@nestjs/common";
import { Notification, NotificationType, Prisma } from "@prisma/client";
import { RealtimeService } from "../realtime/realtime.service";
import { NotificationsQueryDto } from "./dto/notifications-query.dto";
import { NotificationsRepository } from "./notifications.repository";

export interface CreateNotificationInput {
  userId: string;
  organizationId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  payload?: unknown;
}

export interface NotificationsPage {
  data: Notification[];
  meta: { total: number; page: number; limit: number };
}

/**
 * Owns the personal-inbox surface (list/read/delete) and the shared `create` producer
 * other modules (listing state machine, sessions, …) call to raise a notification and
 * broadcast `notification:new`. All Prisma access goes through NotificationsRepository.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly repo: NotificationsRepository,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async create(input: CreateNotificationInput): Promise<Notification> {
    const notification = await this.repo.create({
      userId: input.userId,
      organizationId: input.organizationId,
      type: input.type,
      title: input.title,
      body: input.body,
      // Json columns are the one legitimate unknown → structured-value boundary;
      // narrowed to Prisma's own input type rather than `any`.
      payload: input.payload as Prisma.InputJsonValue | undefined,
    });
    this.realtime?.emitNotificationNew(input.userId, notification);
    return notification;
  }

  async listForUser(userId: string, query: NotificationsQueryDto): Promise<NotificationsPage> {
    const unreadOnly = query.unread === "1";
    const [data, total] = await Promise.all([
      this.repo.findManyForUser(userId, { unreadOnly, skip: query.skip, take: query.limitValue }),
      this.repo.countForUser(userId, { unreadOnly }),
    ]);
    return { data, meta: { total, page: query.pageValue, limit: query.limitValue } };
  }

  async markRead(id: string, userId: string): Promise<Notification> {
    const updated = await this.repo.markRead(id, userId);
    if (!updated) {
      throw new NotFoundException("Notification not found");
    }
    return updated;
  }

  async markAllRead(userId: string): Promise<void> {
    await this.repo.markAllRead(userId);
  }

  async remove(id: string, userId: string): Promise<void> {
    const removed = await this.repo.remove(id, userId);
    if (!removed) {
      throw new NotFoundException("Notification not found");
    }
  }
}

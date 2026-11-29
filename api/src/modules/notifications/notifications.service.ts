import { Injectable, NotFoundException, Optional } from "@nestjs/common";
import { Notification, NotificationType, Prisma } from "@prisma/client";
import { RealtimeService } from "../realtime/realtime.service";
import { NotificationsQueryDto } from "./dto/notifications-query.dto";
import { NotificationFilter, NotificationsRepository } from "./notifications.repository";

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
  /** `unread` = the caller's unread count, independent of the list filters (drives the bell badge). */
  meta: { total: number; page: number; limit: number; unread: number };
}

/** `unread=1` → unread only, `read=1` → read only (the DTO rejects both together). */
function readFilter(query: NotificationsQueryDto): boolean | undefined {
  if (query.unread === "1") {
    return false;
  }
  return query.read === "1" ? true : undefined;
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
    const filter: NotificationFilter = {
      read: readFilter(query),
      types: query.type,
    };
    const [data, total, unread] = await Promise.all([
      this.repo.findManyForUser(userId, { ...filter, skip: query.skip, take: query.limitValue }),
      this.repo.countForUser(userId, filter),
      this.repo.countUnread(userId),
    ]);
    return { data, meta: { total, page: query.pageValue, limit: query.limitValue, unread } };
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

  /** Deletes the caller's read notifications; returns the number removed. */
  removeRead(userId: string): Promise<number> {
    return this.repo.removeRead(userId);
  }

  async remove(id: string, userId: string): Promise<void> {
    const removed = await this.repo.remove(id, userId);
    if (!removed) {
      throw new NotFoundException("Notification not found");
    }
  }
}

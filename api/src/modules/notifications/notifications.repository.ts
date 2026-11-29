import { Injectable } from "@nestjs/common";
import { Notification, NotificationType, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export interface CreateNotificationData {
  userId: string;
  organizationId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  payload?: Prisma.InputJsonValue;
}

/** `read`: `false` → unread only, `true` → read only, absent → both. `types`: `type IN (...)`. */
export interface NotificationFilter {
  read?: boolean;
  types?: NotificationType[];
}

export interface FindManyOpts extends NotificationFilter {
  skip: number;
  take: number;
}

export function buildNotificationWhere(
  userId: string,
  filter: NotificationFilter,
): Prisma.NotificationWhereInput {
  const where: Prisma.NotificationWhereInput = { user_id: userId };
  if (filter.read !== undefined) {
    where.readAt = filter.read ? { not: null } : null;
  }
  if (filter.types?.length) {
    where.type = { in: filter.types };
  }
  return where;
}

@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: CreateNotificationData): Promise<Notification> {
    return this.prisma.tenant.notification.create({
      data: {
        user_id: data.userId,
        organization_id: data.organizationId,
        type: data.type,
        title: data.title,
        body: data.body,
        payload: data.payload,
      },
    });
  }

  findManyForUser(userId: string, opts: FindManyOpts): Promise<Notification[]> {
    return this.prisma.tenant.notification.findMany({
      where: buildNotificationWhere(userId, opts),
      orderBy: { created_at: "desc" },
      skip: opts.skip,
      take: opts.take,
    });
  }

  countForUser(userId: string, filter: NotificationFilter): Promise<number> {
    return this.prisma.tenant.notification.count({
      where: buildNotificationWhere(userId, filter),
    });
  }

  countUnread(userId: string): Promise<number> {
    return this.countForUser(userId, { read: false });
  }

  async markRead(id: string, userId: string): Promise<Notification | null> {
    const { count } = await this.prisma.tenant.notification.updateMany({
      where: { id, user_id: userId },
      data: { readAt: new Date() },
    });
    if (count === 0) {
      return null;
    }
    return this.prisma.tenant.notification.findFirst({ where: { id, user_id: userId } });
  }

  async markAllRead(userId: string): Promise<number> {
    const { count } = await this.prisma.tenant.notification.updateMany({
      where: { user_id: userId, readAt: null },
      data: { readAt: new Date() },
    });
    return count;
  }

  async remove(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.tenant.notification.deleteMany({
      where: { id, user_id: userId },
    });
    return count > 0;
  }

  /** Deletes every read notification of `userId`; returns how many were removed. */
  async removeRead(userId: string): Promise<number> {
    const { count } = await this.prisma.tenant.notification.deleteMany({
      where: { user_id: userId, readAt: { not: null } },
    });
    return count;
  }
}

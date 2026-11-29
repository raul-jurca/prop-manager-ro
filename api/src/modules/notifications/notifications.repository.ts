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

export interface FindManyOpts {
  unreadOnly: boolean;
  skip: number;
  take: number;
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
      where: { user_id: userId, ...(opts.unreadOnly ? { readAt: null } : {}) },
      orderBy: { created_at: "desc" },
      skip: opts.skip,
      take: opts.take,
    });
  }

  countForUser(userId: string, opts: { unreadOnly: boolean }): Promise<number> {
    return this.prisma.tenant.notification.count({
      where: { user_id: userId, ...(opts.unreadOnly ? { readAt: null } : {}) },
    });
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
}

import { Injectable } from "@nestjs/common";
import { Notification, NotificationType, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RealtimeService } from "../realtime/realtime.service";

export interface CreateNotificationInput {
  userId: string;
  organizationId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  payload?: unknown;
}

/**
 * Minimal producer used by other modules (e.g. the listing state machine) to raise a
 * notification and broadcast `notification:new`. The Notifications module (plan 09)
 * extends this with the read/list/delete query surface — this `create` contract is
 * the shared cross-module signature and stays stable.
 *
 * `Notification` carries a nullable `organization_id`, so the base client accepts the
 * create without the tenant extension; `user_id` scoping is the caller's responsibility.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  async create(input: CreateNotificationInput): Promise<Notification> {
    const notification = await this.prisma.notification.create({
      data: {
        user_id: input.userId,
        organization_id: input.organizationId,
        type: input.type,
        title: input.title,
        body: input.body,
        ...(input.payload !== undefined
          ? { payload: input.payload as Prisma.InputJsonValue }
          : {}),
      },
    });
    this.realtime.emitNotificationNew(input.userId, notification);
    return notification;
  }
}

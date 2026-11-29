import { Controller, Delete, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { Notification } from "@prisma/client";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { NotificationsQueryDto } from "./dto/notifications-query.dto";
import { NotificationsPage, NotificationsService } from "./notifications.service";

@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentUser() user: AccessTokenPayload,
    @Query() query: NotificationsQueryDto,
  ): Promise<NotificationsPage> {
    return this.notifications.listForUser(user.sub, query);
  }

  @Post(":id/read")
  @HttpCode(200)
  @Audit({ action: "notification.mark_read", entity: "Notification" })
  markRead(
    @Param("id") id: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<Notification> {
    return this.notifications.markRead(id, user.sub);
  }

  @Post("read-all")
  @HttpCode(204)
  @Audit({ action: "notification.mark_all_read", entity: "Notification" })
  async markAllRead(@CurrentUser() user: AccessTokenPayload): Promise<void> {
    await this.notifications.markAllRead(user.sub);
  }

  // Declared before DELETE /:id so "read" is never captured as an id.
  @Delete("read")
  @HttpCode(204)
  @Audit({ action: "notification.delete_read", entity: "Notification" })
  async removeRead(@CurrentUser() user: AccessTokenPayload): Promise<void> {
    await this.notifications.removeRead(user.sub);
  }

  @Delete(":id")
  @HttpCode(204)
  @Audit({ action: "notification.delete", entity: "Notification" })
  async remove(@Param("id") id: string, @CurrentUser() user: AccessTokenPayload): Promise<void> {
    await this.notifications.remove(id, user.sub);
  }
}

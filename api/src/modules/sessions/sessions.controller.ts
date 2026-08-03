import { Controller, Delete, Get, HttpCode, Param, Post } from "@nestjs/common";
import { Role } from "@prisma/client";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { AccessTokenPayload } from "../auth/auth.types";
import { SessionsService } from "./sessions.service";
import { ConcurrentSessionGroupDto, UserSessionDto } from "./sessions.types";

@Controller("sessions")
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get()
  @Roles(Role.SYSTEM_ADMINISTRATOR)
  @CheckAbilities({ action: "read", subject: "UserSession" })
  list(@CurrentUser() user: AccessTokenPayload): Promise<UserSessionDto[]> {
    return this.sessions.list(user.sid);
  }

  @Get("concurrent")
  @Roles(Role.SYSTEM_ADMINISTRATOR)
  @CheckAbilities({ action: "read", subject: "UserSession" })
  concurrent(@CurrentUser() user: AccessTokenPayload): Promise<ConcurrentSessionGroupDto[]> {
    return this.sessions.concurrentGroups(user.sid);
  }

  // Deliberately no @Roles/@CheckAbilities: authorization here is row-level
  // (the caller's own session, or SYSTEM_ADMINISTRATOR) and is enforced inside
  // SessionsService.terminate() via assertCanTerminateSession — see Task 3/4.
  @Delete(":sessionId")
  @HttpCode(204)
  @Audit({ action: "session.terminate", entity: "UserSession" })
  terminate(
    @Param("sessionId") sessionId: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<void> {
    return this.sessions.terminate(sessionId, user);
  }

  @Delete("user/:userId")
  @HttpCode(204)
  @Roles(Role.SYSTEM_ADMINISTRATOR)
  @CheckAbilities({ action: "delete", subject: "UserSession" })
  @Audit({ action: "session.terminateAll", entity: "UserSession" })
  terminateAllForUser(@Param("userId") userId: string): Promise<void> {
    return this.sessions.terminateAllForUser(userId);
  }

  @Post("user/:userId/notify")
  @HttpCode(204)
  @Roles(Role.SYSTEM_ADMINISTRATOR)
  @CheckAbilities({ action: "read", subject: "UserSession" })
  @Audit({ action: "session.notify", entity: "UserSession" })
  notify(@Param("userId") userId: string): Promise<void> {
    return this.sessions.notifyUser(userId);
  }
}

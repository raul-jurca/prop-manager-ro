import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { AccessTokenPayload } from "../auth/auth.types";
import { SessionService } from "../auth/session.service";
import { NotificationsService } from "../notifications/notifications.service";
import { RealtimeService } from "../realtime/realtime.service";
import { SessionsRepository } from "./sessions.repository";
import { ConcurrentSessionGroupDto, UserSessionDto } from "./sessions.types";
import {
  assertCanTerminateSession,
  groupConcurrentSessions,
  toUserSessionDto,
} from "./sessions.util";

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: SessionsRepository,
    private readonly authSessions: SessionService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(currentSessionId: string | null): Promise<UserSessionDto[]> {
    const rows = await this.repo.findAllActive();
    const organizationIds = [
      ...new Set(rows.map((row) => row.organization_id).filter((id): id is string => id !== null)),
    ];
    const organizationNames = await this.repo.findOrganizationNames(organizationIds);
    return rows.map((row) => toUserSessionDto(row, organizationNames, currentSessionId));
  }

  async concurrentGroups(currentSessionId: string | null): Promise<ConcurrentSessionGroupDto[]> {
    const sessions = await this.list(currentSessionId);
    return groupConcurrentSessions(sessions);
  }

  async terminate(sessionId: string, caller: AccessTokenPayload): Promise<void> {
    const session = await this.repo.findById(sessionId);
    if (!session || !session.isActive) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Session not found." });
    }
    assertCanTerminateSession(caller, session);

    await this.prisma.$transaction(async (tx) => {
      await this.authSessions.deactivateOne(tx, sessionId);
    });
    this.realtime.emitSessionTerminated(session.user_id, { sessionId, reason: "ADMIN" });
  }

  async terminateAllForUser(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "User not found." });
    }
    const sessionIds = await this.repo.findActiveIdsForUser(userId);
    if (sessionIds.length === 0) {
      return;
    }
    await this.prisma.$transaction(async (tx) => {
      await this.authSessions.deactivateAllForUser(tx, userId);
    });
    for (const sessionId of sessionIds) {
      this.realtime.emitSessionTerminated(userId, { sessionId, reason: "ADMIN" });
    }
  }

  async notifyUser(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "User not found." });
    }
    await this.notifications.create({
      userId: user.id,
      organizationId: user.organization_id,
      type: "GENERIC",
      title: "Security notice",
      body: "An administrator flagged activity on your account. Please review your active sessions.",
    });
  }
}

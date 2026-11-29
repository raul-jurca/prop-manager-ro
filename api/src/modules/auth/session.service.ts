import { Injectable } from "@nestjs/common";
import { DeviceType, Prisma, UserSession } from "@prisma/client";
import { Request } from "express";
import { PrismaService } from "../../prisma/prisma.service";
import type { SessionRef } from "../realtime/realtime.service";

interface DeviceInfo {
  deviceType: DeviceType;
  browser: string;
  os: string;
}

@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  parseUserAgent(ua: string): DeviceInfo {
    const value = ua || "";
    const deviceType: DeviceType = /tablet|ipad/i.test(value)
      ? "tablet"
      : /mobi|iphone|android/i.test(value)
        ? "mobile"
        : "desktop";

    const browser = /edg/i.test(value)
      ? "Edge"
      : /chrome|crios/i.test(value)
        ? "Chrome"
        : /firefox|fxios/i.test(value)
          ? "Firefox"
          : /safari/i.test(value)
            ? "Safari"
            : "Unknown";

    const os = /windows/i.test(value)
      ? "Windows"
      : /iphone|ipad|ios/i.test(value)
        ? "iOS"
        : /mac os x/i.test(value)
          ? "macOS"
          : /android/i.test(value)
            ? "Android"
            : /linux/i.test(value)
              ? "Linux"
              : "Unknown";

    return { deviceType, browser, os };
  }

  formatDevice(session: DeviceInfo): string {
    const device = session.deviceType.charAt(0).toUpperCase() + session.deviceType.slice(1);
    return `${session.browser} on ${session.os} · ${device}`;
  }

  deriveDeviceInfo(req: Request): DeviceInfo & { ipAddress: string; location: string } {
    const ua = req.headers["user-agent"] ?? "";
    const info = this.parseUserAgent(ua);
    const ipAddress = req.ip ?? "0.0.0.0";
    // Geo-IP resolution is out of scope for this slice.
    return { ...info, ipAddress, location: "Unknown" };
  }

  findActiveByUser(userId: string): Promise<UserSession | null> {
    return this.prisma.userSession.findFirst({
      where: { user_id: userId, isActive: true, terminatedAt: null },
      orderBy: { loginAt: "desc" },
    });
  }

  create(
    tx: Prisma.TransactionClient,
    input: { userId: string; organizationId: string | null; req: Request },
  ): Promise<UserSession> {
    const info = this.deriveDeviceInfo(input.req);
    return tx.userSession.create({
      data: {
        user_id: input.userId,
        organization_id: input.organizationId,
        deviceType: info.deviceType,
        browser: info.browser,
        os: info.os,
        ipAddress: info.ipAddress,
        location: info.location,
      },
    });
  }

  /**
   * Deactivates every active session of the user and returns exactly the rows it ended
   * (one statement, so a session committed concurrently is either ended and returned, or
   * left alone) — callers emit the realtime events for them after their transaction commits.
   */
  async deactivateAllForUser(tx: Prisma.TransactionClient, userId: string): Promise<SessionRef[]> {
    const rows = await tx.userSession.updateManyAndReturn({
      where: { user_id: userId, isActive: true },
      data: { isActive: false, terminatedAt: new Date() },
      select: { id: true, user_id: true, organization_id: true },
    });
    return rows.map((row) => ({
      sessionId: row.id,
      userId: row.user_id,
      organizationId: row.organization_id,
    }));
  }

  deactivateOne(tx: Prisma.TransactionClient, sessionId: string): Promise<Prisma.BatchPayload> {
    return tx.userSession.updateMany({
      where: { id: sessionId, isActive: true },
      data: { isActive: false, terminatedAt: new Date() },
    });
  }

  isActive(sessionId: string): Promise<UserSession | null> {
    return this.prisma.userSession.findFirst({
      where: { id: sessionId, isActive: true, terminatedAt: null },
    });
  }
}

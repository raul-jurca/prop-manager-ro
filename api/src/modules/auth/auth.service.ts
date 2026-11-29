import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { OrgStatus, Prisma, Role, UserStatus } from "@prisma/client";
import { randomUUID } from "crypto";
import { Request, Response } from "express";
import { CryptoService } from "../../common/services/crypto.service";
import { PasswordPolicyService } from "../../common/services/password-policy.service";
import { MailService } from "../../mail/mail.service";
import { PrismaService } from "../../prisma/prisma.service";
import { RealtimeService } from "../realtime/realtime.service";
import { UsersMapper } from "../users/users.mapper";
import { AccessTokenPayload, AuthMeResponse, AuthSession } from "./auth.types";
import { ConfirmOverrideDto } from "./dto/confirm-override.dto";
import { ConfirmResetDto } from "./dto/confirm-reset.dto";
import { LoginDto } from "./dto/login.dto";
import { ResetPasswordDto } from "./dto/reset-password.dto";
import { SessionService } from "./session.service";
import { TokenService } from "./token.service";

const REFRESH_COOKIE = "refresh_token";
const REFRESH_PATH = "/api/auth";

/** issueSession result: the HTTP body plus the new session id (internal only). */
interface IssuedSession {
  auth: AuthSession;
  sessionId: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    private readonly passwordPolicy: PasswordPolicyService,
    private readonly realtime: RealtimeService,
  ) {}

  async login(dto: LoginDto, req: Request, res: Response): Promise<AuthSession> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { organization: { select: { status: true } } },
    });
    if (!user) {
      throw new UnauthorizedException("Invalid credentials");
    }
    this.assertNotLocked(user);
    if (!(await this.crypto.comparePassword(dto.password, user.passwordHash))) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const existing = await this.sessions.findActiveByUser(user.id);
    if (existing) {
      const confirmToken = await this.tokens.signConfirm(user.id);
      throw new ConflictException({
        code: "ACTIVE_SESSION_EXISTS",
        confirmToken,
        existingSession: {
          device: this.sessions.formatDevice(existing),
          location: existing.location,
          lastActivity: existing.lastActivityAt.toISOString(),
          loginAt: existing.loginAt.toISOString(),
        },
      });
    }

    const issued = await this.issueSession(
      user.id,
      user.email,
      user.role,
      user.organization_id,
      req,
      res,
      true,
    );
    this.realtime.emitSessionStarted({
      sessionId: issued.sessionId,
      userId: user.id,
      organizationId: user.organization_id,
    });
    return issued.auth;
  }

  async confirmOverride(
    dto: ConfirmOverrideDto,
    req: Request,
    res: Response,
  ): Promise<AuthSession> {
    let sub: string;
    try {
      ({ sub } = await this.tokens.verifyConfirm(dto.confirmToken));
    } catch {
      throw new UnauthorizedException("Invalid or expired confirm token");
    }
    const user = await this.prisma.user.findUnique({ where: { id: sub } });
    if (!user) {
      throw new UnauthorizedException("Invalid or expired confirm token");
    }
    const { issued, displaced } = await this.prisma.$transaction(async (tx) => {
      const displaced = await this.sessions.deactivateAllForUser(tx, user.id);
      await tx.refreshToken.updateMany({
        where: { user_id: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      const issued = await this.issueSession(
        user.id,
        user.email,
        user.role,
        user.organization_id,
        req,
        res,
        false,
        tx,
      );
      return { issued, displaced };
    });

    // Only after the commit: the displaced tabs learn they were overridden (and lose their sockets).
    for (const session of displaced) {
      this.realtime.emitSessionEnded(session, "OVERRIDDEN");
    }
    this.realtime.emitSessionStarted({
      sessionId: issued.sessionId,
      userId: user.id,
      organizationId: user.organization_id,
    });
    return issued.auth;
  }

  async refresh(req: Request, res: Response): Promise<AuthSession> {
    const raw = this.readRefreshCookie(req);
    if (!raw) {
      throw new UnauthorizedException("Missing refresh token");
    }
    let payload: Awaited<ReturnType<TokenService["verifyRefresh"]>>;
    try {
      payload = await this.tokens.verifyRefresh(raw);
    } catch {
      throw new UnauthorizedException("Invalid refresh token");
    }
    const row = await this.prisma.refreshToken.findUnique({ where: { id: payload.jti } });
    if (!row || !(await this.crypto.compareToken(raw, row.tokenHash))) {
      throw new UnauthorizedException("Invalid refresh token");
    }
    if (row.revokedAt) {
      // Revoked without a successor ⇒ the session was ended on purpose (override,
      // logout, password reset): no theft, so the user's other sessions stay alive.
      if (!row.replacedById) {
        throw new UnauthorizedException("SESSION_TERMINATED");
      }
      // Reuse of an already-rotated token ⇒ theft: revoke the whole chain.
      const revoked = await this.prisma.$transaction(async (tx) => {
        await tx.refreshToken.updateMany({
          where: { user_id: row.user_id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return this.sessions.deactivateAllForUser(tx, row.user_id);
      });
      for (const session of revoked) {
        this.realtime.emitSessionEnded(session, "TOKEN_REUSE");
      }
      throw new UnauthorizedException("Refresh token reuse detected");
    }
    if (row.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("Expired refresh token");
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    return this.prisma.$transaction(async (tx) => {
      const jti = randomUUID();
      const refresh = await this.tokens.signRefresh({ sub: user.id, sid: payload.sid, jti });
      const tokenHash = await this.crypto.hashToken(refresh.token);
      await tx.refreshToken.create({
        data: { id: jti, user_id: user.id, tokenHash, expiresAt: refresh.expiresAt },
      });
      await tx.refreshToken.update({
        where: { id: row.id },
        data: { revokedAt: new Date(), replacedById: jti },
      });
      this.setRefreshCookie(res, refresh.token, refresh.expiresAt);
      return this.tokens.signAccess({
        sub: user.id,
        email: user.email,
        role: user.role,
        organization_id: user.organization_id,
        sid: payload.sid,
      });
    });
  }

  async logout(
    user: { sub: string; sid: string; organization_id: string | null },
    res: Response,
  ): Promise<void> {
    const [ended] = await this.prisma.$transaction([
      this.prisma.userSession.updateMany({
        where: { id: user.sid, isActive: true },
        data: { isActive: false, terminatedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { user_id: user.sub, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    this.clearRefreshCookie(res);
    if (ended.count > 0) {
      this.realtime.emitSessionEnded(
        { sessionId: user.sid, userId: user.sub, organizationId: user.organization_id },
        "LOGOUT",
      );
    }
  }

  async me(payload: AccessTokenPayload): Promise<AuthMeResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { organization: true },
    });
    if (!user) {
      throw new UnauthorizedException("Invalid session");
    }
    // Deactivating a user / suspending an org does not end live sessions — re-check here.
    this.assertNotLocked(user);
    const { organization } = user;
    return {
      user: UsersMapper.toResponse(user),
      organization: organization
        ? {
            id: organization.id,
            name: organization.name,
            cui: organization.cui,
            city: organization.city,
            subdomain: organization.subdomain,
            plan: organization.plan,
            status: organization.status,
          }
        : null,
    };
  }

  /**
   * Always resolves — never reveals whether `dto.email` belongs to an account.
   */
  async requestPasswordReset(dto: ResetPasswordDto): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) {
      return;
    }
    const jti = randomUUID();
    const reset = await this.tokens.signPasswordReset({ sub: user.id, jti });
    const tokenHash = await this.crypto.hashToken(reset.token);
    await this.prisma.passwordResetToken.create({
      data: { id: jti, user_id: user.id, tokenHash, expiresAt: reset.expiresAt },
    });
    const resetUrl = `${this.config.getOrThrow<string>("FRONTEND_URL")}/reset-password?token=${reset.token}`;
    await this.mail.sendPasswordReset(user.email, { resetUrl });
  }

  async confirmPasswordReset(dto: ConfirmResetDto): Promise<void> {
    let payload: Awaited<ReturnType<TokenService["verifyPasswordReset"]>>;
    try {
      payload = await this.tokens.verifyPasswordReset(dto.token);
    } catch {
      throw new UnauthorizedException("Invalid or expired reset token");
    }
    const row = await this.prisma.passwordResetToken.findUnique({ where: { id: payload.jti } });
    if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("Invalid or expired reset token");
    }
    if (!(await this.crypto.compareToken(dto.token, row.tokenHash))) {
      throw new UnauthorizedException("Invalid or expired reset token");
    }

    // Throws BadRequestException({ code: "VALIDATION_ERROR", ... }) for a weak password.
    this.passwordPolicy.assert(dto.newPassword, "newPassword");

    const passwordHash = await this.crypto.hashPassword(dto.newPassword);
    const ended = await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
      await tx.user.update({ where: { id: row.user_id }, data: { passwordHash } });
      const sessions = await this.sessions.deactivateAllForUser(tx, row.user_id);
      await tx.refreshToken.updateMany({
        where: { user_id: row.user_id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return sessions;
    });

    for (const session of ended) {
      this.realtime.emitSessionEnded(session, "PASSWORD_RESET");
    }
  }

  private async issueSession(
    userId: string,
    email: string,
    role: Role,
    organizationId: string | null,
    req: Request,
    res: Response,
    withOwnTx: boolean,
    existingTx?: Prisma.TransactionClient,
  ): Promise<IssuedSession> {
    const run = async (tx: Prisma.TransactionClient): Promise<IssuedSession> => {
      const session = await this.sessions.create(tx, { userId, organizationId, req });
      const jti = randomUUID();
      const refresh = await this.tokens.signRefresh({ sub: userId, sid: session.id, jti });
      const tokenHash = await this.crypto.hashToken(refresh.token);
      await tx.refreshToken.create({
        data: { id: jti, user_id: userId, tokenHash, expiresAt: refresh.expiresAt },
      });
      await tx.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
      this.setRefreshCookie(res, refresh.token, refresh.expiresAt);
      const auth = await this.tokens.signAccess({
        sub: userId,
        email,
        role,
        organization_id: organizationId,
        sid: session.id,
      });
      return { auth, sessionId: session.id };
    };
    if (existingTx) {
      return run(existingTx);
    }
    if (withOwnTx) {
      return this.prisma.$transaction(run);
    }
    return run(this.prisma);
  }

  /** 423 LOCKED for an inactive/removed user or a suspended organization. */
  private assertNotLocked(user: {
    status: UserStatus;
    organization: { status: OrgStatus } | null;
  }): void {
    if (
      user.status === "INACTIVE" ||
      user.status === "REMOVED" ||
      user.organization?.status === "SUSPENDED"
    ) {
      throw new HttpException(
        { statusCode: 423, code: "LOCKED", message: "Account is locked or suspended." },
        HttpStatus.LOCKED,
      );
    }
  }

  private readRefreshCookie(req: Request): string | undefined {
    const cookies = (req as { cookies?: Record<string, string> }).cookies;
    return cookies?.[REFRESH_COOKIE];
  }

  private setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: this.config.getOrThrow<string>("NODE_ENV") === "production",
      sameSite: "lax",
      path: REFRESH_PATH,
      expires: expiresAt,
    });
  }

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_PATH });
  }
}

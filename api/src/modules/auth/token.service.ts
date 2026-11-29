import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService, JwtSignOptions } from "@nestjs/jwt";
import { Role } from "@prisma/client";
import {
  AuthSession,
  ConfirmTokenPayload,
  PasswordResetTokenPayload,
  RefreshTokenPayload,
} from "./auth.types";

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async signAccess(input: {
    sub: string;
    email: string;
    role: Role;
    organization_id: string | null;
    sid: string;
  }): Promise<AuthSession> {
    const token = await this.jwt.signAsync(
      { ...input, type: "access" },
      {
        secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"),
        expiresIn: this.config.getOrThrow<string>(
          "JWT_ACCESS_EXPIRES",
        ) as JwtSignOptions["expiresIn"],
      },
    );
    const decoded = this.jwt.decode<{ exp: number }>(token);
    return { token, expiresAt: new Date(decoded.exp * 1000).toISOString() };
  }

  async signRefresh(input: {
    sub: string;
    sid: string;
    jti: string;
  }): Promise<{ token: string; expiresAt: Date }> {
    const token = await this.jwt.signAsync(
      { ...input, type: "refresh" },
      {
        secret: this.config.getOrThrow<string>("JWT_REFRESH_SECRET"),
        expiresIn: this.config.getOrThrow<string>(
          "JWT_REFRESH_EXPIRES",
        ) as JwtSignOptions["expiresIn"],
      },
    );
    const decoded = this.jwt.decode<{ exp: number }>(token);
    return { token, expiresAt: new Date(decoded.exp * 1000) };
  }

  verifyRefresh(token: string): Promise<RefreshTokenPayload> {
    return this.jwt.verifyAsync<RefreshTokenPayload>(token, {
      secret: this.config.getOrThrow<string>("JWT_REFRESH_SECRET"),
    });
  }

  signConfirm(sub: string): Promise<string> {
    return this.jwt.signAsync(
      { sub, type: "session-override" },
      { secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"), expiresIn: "5m" },
    );
  }

  async verifyConfirm(token: string): Promise<{ sub: string }> {
    const payload = await this.jwt.verifyAsync<ConfirmTokenPayload>(token, {
      secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"),
    });
    if (payload.type !== "session-override") {
      throw new Error("Invalid confirm token type");
    }
    return { sub: payload.sub };
  }

  /** `expiresIn` defaults to 1 h (self-service reset); invitations use 7 days. */
  async signPasswordReset(
    input: { sub: string; jti: string },
    expiresIn: JwtSignOptions["expiresIn"] = "1h",
  ): Promise<{
    token: string;
    expiresAt: Date;
  }> {
    const token = await this.jwt.signAsync(
      { ...input, type: "password-reset" },
      { secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"), expiresIn },
    );
    const decoded = this.jwt.decode<{ exp: number }>(token);
    return { token, expiresAt: new Date(decoded.exp * 1000) };
  }

  async verifyPasswordReset(token: string): Promise<PasswordResetTokenPayload> {
    const payload = await this.jwt.verifyAsync<PasswordResetTokenPayload>(token, {
      secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"),
    });
    if (payload.type !== "password-reset") {
      throw new Error("Invalid password reset token type");
    }
    return payload;
  }
}

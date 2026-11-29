import { randomBytes, randomUUID } from "crypto";
import { ConfigService } from "@nestjs/config";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
import { CryptoService } from "../../common/services/crypto.service";
import { MailService } from "../../mail/mail.service";
import { RealtimeService } from "../realtime/realtime.service";
import { TokenService } from "../auth/token.service";
import { AccessTokenPayload } from "../auth/auth.types";
import { InviteUserDto } from "./dto/invite-user.dto";
import { UpdateRoleDto } from "./dto/update-role.dto";
import { UpdateUserDto } from "./dto/update-user.dto";
import { buildInitials, splitName, UserResponseDto, UsersMapper } from "./users.mapper";
import {
  InviteTokenInput,
  OrganizationCounts,
  UpdateProfileInput,
  UsersRepository,
} from "./users.repository";

const INVITE_TOKEN_TTL = "7d";

@Injectable()
export class UsersService {
  constructor(
    private readonly repo: UsersRepository,
    private readonly crypto: CryptoService,
    private readonly mail: MailService,
    private readonly realtime: RealtimeService,
    private readonly config: ConfigService,
    private readonly tokens: TokenService,
  ) {}

  async list(caller: AccessTokenPayload, organizationId?: string): Promise<UserResponseDto[]> {
    const where: Prisma.UserWhereInput =
      caller.role === "SYSTEM_ADMINISTRATOR"
        ? organizationId
          ? { organization_id: organizationId }
          : {}
        : { organization_id: caller.organization_id };
    const users = await this.repo.findMany(where);
    return users.map((u) => UsersMapper.toResponse(u));
  }

  async getById(caller: AccessTokenPayload, id: string): Promise<UserResponseDto> {
    return UsersMapper.toResponse(await this.findVisibleOrThrow(caller, id));
  }

  async invite(caller: AccessTokenPayload, dto: InviteUserDto): Promise<UserResponseDto> {
    if (caller.role !== "SYSTEM_ADMINISTRATOR" && dto.organization_id !== caller.organization_id) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Cannot invite users into another organization.",
      });
    }
    if (dto.role === "SYSTEM_ADMINISTRATOR" && caller.role !== "SYSTEM_ADMINISTRATOR") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Only a System Administrator can create another System Administrator.",
      });
    }

    const existing = await this.repo.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException({
        code: "CONFLICT",
        message: "A user with this email already exists.",
      });
    }

    const { firstName, lastName } = splitName(dto.name);
    const avatarInitials = buildInitials(dto.name);

    // Never returned or logged: a random, immediately-hashed placeholder. The
    // invited user sets their real (strength-validated) password via the
    // reset-password/confirm flow using the token created below.
    const tempPassword = randomBytes(24).toString("hex");
    const passwordHash = await this.crypto.hashPassword(tempPassword);
    const userId = randomUUID();
    const { rawToken, row: inviteToken } = await this.createInviteToken(userId);

    const { user, organization } = await this.repo.createWithLimitCheck({
      userId,
      organizationId: dto.organization_id,
      email: dto.email,
      firstName,
      lastName,
      avatarInitials,
      role: dto.role,
      passwordHash,
      inviteToken,
    });

    this.emitCountChanged(dto.organization_id, organization);
    await this.sendInviteMail(dto.email, rawToken, organization.name);

    return UsersMapper.toResponse(user);
  }

  async updateRole(
    caller: AccessTokenPayload,
    id: string,
    dto: UpdateRoleDto,
  ): Promise<UserResponseDto> {
    const target = await this.findVisibleOrThrow(caller, id);
    if (caller.role !== "SYSTEM_ADMINISTRATOR" && dto.role === "SYSTEM_ADMINISTRATOR") {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Org Admin cannot grant the System Administrator role.",
      });
    }
    const updated = await this.repo.updateRole(target.id, dto.role);
    return UsersMapper.toResponse(updated);
  }

  async toggleStatus(caller: AccessTokenPayload, id: string): Promise<UserResponseDto> {
    const target = await this.findVisibleOrThrow(caller, id);
    if (target.status !== "ACTIVE" && target.status !== "INACTIVE") {
      throw new ConflictException({
        code: "CONFLICT",
        message: "Only active or inactive users can have their status toggled.",
      });
    }

    const goingActive = target.status === "INACTIVE";
    const { user, organization } = await this.repo.toggleStatus(
      target.id,
      target.organization_id,
      goingActive,
    );

    this.emitCountChanged(target.organization_id, organization);

    return UsersMapper.toResponse(user);
  }

  async remove(caller: AccessTokenPayload, id: string): Promise<UserResponseDto> {
    const target = await this.findVisibleOrThrow(caller, id);
    if (target.status === "REMOVED") {
      throw new ConflictException({ code: "CONFLICT", message: "User is already removed." });
    }

    const { user, organization } = await this.repo.remove(
      target.id,
      target.organization_id,
      target.status,
    );

    this.emitCountChanged(target.organization_id, organization);

    return UsersMapper.toResponse(user);
  }

  /** Profile edit (name / phone / MFA). Email, role, status and org are not editable here. */
  async update(
    caller: AccessTokenPayload,
    id: string,
    dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    const target = await this.findVisibleOrThrow(caller, id);
    const phone = dto.phone !== undefined ? dto.phone : target.phone;
    const mfaMethod = dto.mfaMethod ?? target.mfaMethod;
    if (mfaMethod === "phone" && !phone) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "A phone number is required when the MFA method is phone.",
      });
    }
    const data: UpdateProfileInput = {};
    if (dto.name !== undefined) {
      Object.assign(data, splitName(dto.name), { avatarInitials: buildInitials(dto.name) });
    }
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.mfaMethod !== undefined) data.mfaMethod = dto.mfaMethod;

    const updated = await this.repo.updateProfile(target.id, data);
    return UsersMapper.toResponse(updated);
  }

  /** INVITED only: replaces the unused invite token with a fresh 7-day one and re-sends the email. */
  async resendInvite(caller: AccessTokenPayload, id: string): Promise<{ ok: true }> {
    const target = await this.findVisibleOrThrow(caller, id);
    if (target.status !== "INVITED") {
      throw new ConflictException({
        code: "CONFLICT",
        message: "Only invited users can have their invitation re-sent.",
      });
    }

    const { rawToken, row } = await this.createInviteToken(target.id);
    const [, organizationName] = await Promise.all([
      this.repo.replaceInviteToken(target.id, row),
      target.organization_id ? this.repo.findOrganizationName(target.organization_id) : null,
    ]);
    await this.sendInviteMail(target.email, rawToken, organizationName ?? "");
    return { ok: true };
  }

  /** REMOVED only: back to ACTIVE, re-checking the user limit (403 USER_LIMIT_REACHED). */
  async restore(caller: AccessTokenPayload, id: string): Promise<UserResponseDto> {
    const target = await this.findVisibleOrThrow(caller, id);
    if (target.status !== "REMOVED") {
      throw new ConflictException({
        code: "CONFLICT",
        message: "Only removed users can be restored.",
      });
    }

    const { user, organization } = await this.repo.restore(target.id, target.organization_id);
    this.emitCountChanged(target.organization_id, organization);
    return UsersMapper.toResponse(user);
  }

  /** 404 when the user does not exist or (non-sysadmin) belongs to another org. */
  private async findVisibleOrThrow(caller: AccessTokenPayload, id: string): Promise<User> {
    const user = await this.repo.findById(id);
    if (
      !user ||
      (caller.role !== "SYSTEM_ADMINISTRATOR" && user.organization_id !== caller.organization_id)
    ) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "User not found." });
    }
    return user;
  }

  /**
   * Invite link token: the same signed `password-reset` JWT `POST /auth/reset-password/confirm`
   * verifies (row id = `jti`), with a 7-day lifetime instead of the self-service 1 h.
   */
  private async createInviteToken(
    userId: string,
  ): Promise<{ rawToken: string; row: InviteTokenInput }> {
    const jti = randomUUID();
    const { token, expiresAt } = await this.tokens.signPasswordReset(
      { sub: userId, jti },
      INVITE_TOKEN_TTL,
    );
    const tokenHash = await this.crypto.hashToken(token);
    return { rawToken: token, row: { id: jti, tokenHash, expiresAt } };
  }

  private async sendInviteMail(
    email: string,
    rawToken: string,
    organizationName: string,
  ): Promise<void> {
    const frontendUrl = this.config.getOrThrow<string>("FRONTEND_URL");
    const inviteUrl = `${frontendUrl}/reset-password?token=${rawToken}`;
    await this.mail.sendInvite(email, { inviteUrl, organizationName });
  }

  private emitCountChanged(
    organizationId: string | null,
    organization: OrganizationCounts | null,
  ): void {
    if (!organizationId || !organization) return;
    this.realtime.emitUserCountChanged(organizationId, {
      organizationId,
      currentUserCount: organization.currentUserCount,
      maxUsers: organization.maxUsers,
    });
  }
}

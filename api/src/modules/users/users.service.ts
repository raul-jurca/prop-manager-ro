import { randomBytes } from "crypto";
import { ConfigService } from "@nestjs/config";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { CryptoService } from "../../common/services/crypto.service";
import { MailService } from "../../mail/mail.service";
import { RealtimeService } from "../realtime/realtime.service";
import { AccessTokenPayload } from "../auth/auth.types";
import { InviteUserDto } from "./dto/invite-user.dto";
import { UpdateRoleDto } from "./dto/update-role.dto";
import { buildInitials, splitName, UserResponseDto, UsersMapper } from "./users.mapper";
import { UsersRepository } from "./users.repository";

const RESET_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

@Injectable()
export class UsersService {
  constructor(
    private readonly repo: UsersRepository,
    private readonly crypto: CryptoService,
    private readonly mail: MailService,
    private readonly realtime: RealtimeService,
    private readonly config: ConfigService,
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
    const user = await this.repo.findById(id);
    if (
      !user ||
      (caller.role !== "SYSTEM_ADMINISTRATOR" && user.organization_id !== caller.organization_id)
    ) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "User not found." });
    }
    return UsersMapper.toResponse(user);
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
    const rawResetToken = randomBytes(32).toString("hex");
    const resetTokenHash = await this.crypto.hashToken(rawResetToken);
    const resetExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    const { user, organization } = await this.repo.createWithLimitCheck({
      organizationId: dto.organization_id,
      email: dto.email,
      firstName,
      lastName,
      avatarInitials,
      role: dto.role,
      passwordHash,
      resetTokenHash,
      resetExpiresAt,
    });

    this.realtime.emitUserCountChanged(dto.organization_id, {
      organizationId: dto.organization_id,
      currentUserCount: organization.currentUserCount,
      maxUsers: organization.maxUsers,
    });

    const frontendUrl = this.config.getOrThrow<string>("FRONTEND_URL");
    const inviteUrl = `${frontendUrl}/reset-password?token=${rawResetToken}`;
    await this.mail.sendInvite(dto.email, { inviteUrl, organizationName: organization.name });

    return UsersMapper.toResponse(user);
  }

  async updateRole(
    caller: AccessTokenPayload,
    id: string,
    dto: UpdateRoleDto,
  ): Promise<UserResponseDto> {
    const target = await this.repo.findById(id);
    if (!target) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "User not found." });
    }
    if (caller.role !== "SYSTEM_ADMINISTRATOR") {
      if (target.organization_id !== caller.organization_id) {
        throw new NotFoundException({ code: "NOT_FOUND", message: "User not found." });
      }
      if (dto.role === "SYSTEM_ADMINISTRATOR") {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          message: "Org Admin cannot grant the System Administrator role.",
        });
      }
    }
    const updated = await this.repo.updateRole(id, dto.role);
    return UsersMapper.toResponse(updated);
  }

  async toggleStatus(caller: AccessTokenPayload, id: string): Promise<UserResponseDto> {
    const target = await this.repo.findById(id);
    if (
      !target ||
      (caller.role !== "SYSTEM_ADMINISTRATOR" && target.organization_id !== caller.organization_id)
    ) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "User not found." });
    }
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

    if (organization && target.organization_id) {
      this.realtime.emitUserCountChanged(target.organization_id, {
        organizationId: target.organization_id,
        currentUserCount: organization.currentUserCount,
        maxUsers: organization.maxUsers,
      });
    }

    return UsersMapper.toResponse(user);
  }

  async remove(caller: AccessTokenPayload, id: string): Promise<UserResponseDto> {
    const target = await this.repo.findById(id);
    if (
      !target ||
      (caller.role !== "SYSTEM_ADMINISTRATOR" && target.organization_id !== caller.organization_id)
    ) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "User not found." });
    }
    if (target.status === "REMOVED") {
      throw new ConflictException({ code: "CONFLICT", message: "User is already removed." });
    }

    const { user, organization } = await this.repo.remove(target.id, target.organization_id);

    if (organization && target.organization_id) {
      this.realtime.emitUserCountChanged(target.organization_id, {
        organizationId: target.organization_id,
        currentUserCount: organization.currentUserCount,
        maxUsers: organization.maxUsers,
      });
    }

    return UsersMapper.toResponse(user);
  }
}

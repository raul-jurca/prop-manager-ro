import { ConfigService } from "@nestjs/config";
import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { CryptoService } from "../../common/services/crypto.service";
import { MailService } from "../../mail/mail.service";
import { RealtimeService } from "../realtime/realtime.service";
import { AccessTokenPayload } from "../auth/auth.types";
import { UserResponseDto, UsersMapper } from "./users.mapper";
import { UsersRepository } from "./users.repository";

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
    return users.map(UsersMapper.toResponse);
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
}

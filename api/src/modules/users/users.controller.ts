import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { InviteUserDto } from "./dto/invite-user.dto";
import { ListUsersQueryDto } from "./dto/list-users-query.dto";
import { UpdateRoleDto } from "./dto/update-role.dto";
import { UpdateUserDto } from "./dto/update-user.dto";
import { UserResponseDto } from "./users.mapper";
import { UsersService } from "./users.service";

@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(Role.ORG_ADMIN)
  @CheckAbilities({ action: "read", subject: "User" })
  list(
    @CurrentUser() user: AccessTokenPayload,
    @Query() query: ListUsersQueryDto,
  ): Promise<UserResponseDto[]> {
    return this.usersService.list(user, query.organizationId);
  }

  @Get(":id")
  @Roles(Role.ORG_ADMIN)
  @CheckAbilities({ action: "read", subject: "User" })
  getById(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
  ): Promise<UserResponseDto> {
    return this.usersService.getById(user, id);
  }

  @Post("invite")
  @Roles(Role.ORG_ADMIN)
  @CheckAbilities({ action: "create", subject: "User" })
  @Audit({ action: "user.invite", entity: "User" })
  invite(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: InviteUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.invite(user, dto);
  }

  @Patch(":id")
  @Roles(Role.ORG_ADMIN)
  @CheckAbilities({ action: "update", subject: "User" })
  @Audit({ action: "user.update", entity: "User" })
  update(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.update(user, id, dto);
  }

  @Post(":id/resend-invite")
  @HttpCode(200)
  @Roles(Role.ORG_ADMIN)
  @CheckAbilities({ action: "update", subject: "User" })
  @Audit({ action: "user.resend-invite", entity: "User" })
  resendInvite(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
  ): Promise<{ ok: true }> {
    return this.usersService.resendInvite(user, id);
  }

  @Post(":id/restore")
  @HttpCode(200)
  @Roles(Role.ORG_ADMIN)
  @CheckAbilities({ action: "update", subject: "User" })
  @Audit({ action: "user.restore", entity: "User" })
  restore(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
  ): Promise<UserResponseDto> {
    return this.usersService.restore(user, id);
  }

  @Patch(":id/role")
  @Roles(Role.ORG_ADMIN)
  @CheckAbilities({ action: "update", subject: "User" })
  @Audit({ action: "user.role-change", entity: "User" })
  updateRole(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
    @Body() dto: UpdateRoleDto,
  ): Promise<UserResponseDto> {
    return this.usersService.updateRole(user, id, dto);
  }

  @Post(":id/toggle-status")
  @HttpCode(200)
  @Roles(Role.ORG_ADMIN)
  @CheckAbilities({ action: "update", subject: "User" })
  @Audit({ action: "user.toggle-status", entity: "User" })
  toggleStatus(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
  ): Promise<UserResponseDto> {
    return this.usersService.toggleStatus(user, id);
  }

  @Delete(":id")
  @HttpCode(200)
  @Roles(Role.ORG_ADMIN)
  @CheckAbilities({ action: "delete", subject: "User" })
  @Audit({ action: "user.remove", entity: "User" })
  remove(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
  ): Promise<UserResponseDto> {
    return this.usersService.remove(user, id);
  }
}

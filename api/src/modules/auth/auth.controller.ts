import { Body, Controller, Get, HttpCode, Post, Req, Res } from "@nestjs/common";
import { Request, Response } from "express";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload, AuthMeResponse, AuthSession } from "./auth.types";
import { AuthService } from "./auth.service";
import { ConfirmOverrideDto } from "./dto/confirm-override.dto";
import { ConfirmResetDto } from "./dto/confirm-reset.dto";
import { LoginDto } from "./dto/login.dto";
import { ResetPasswordDto } from "./dto/reset-password.dto";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("login")
  @HttpCode(200)
  login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    return this.auth.login(dto, req, res);
  }

  @Public()
  @Post("confirm-session-override")
  @HttpCode(200)
  confirmOverride(
    @Body() dto: ConfirmOverrideDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    return this.auth.confirmOverride(dto, req, res);
  }

  @Public()
  @Post("refresh")
  @HttpCode(200)
  refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<AuthSession> {
    return this.auth.refresh(req, res);
  }

  @Post("logout")
  @HttpCode(204)
  async logout(
    @CurrentUser() user: AccessTokenPayload,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(user, res);
  }

  @Get("me")
  me(@CurrentUser() user: AccessTokenPayload): Promise<AuthMeResponse> {
    return this.auth.me(user);
  }

  @Public()
  @Post("reset-password")
  @HttpCode(204)
  @Audit({ action: "auth.password_reset_requested", entity: "User" })
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    await this.auth.requestPasswordReset(dto);
  }

  @Public()
  @Post("reset-password/confirm")
  @HttpCode(204)
  @Audit({ action: "auth.password_reset_confirmed", entity: "User" })
  async confirmResetPassword(@Body() dto: ConfirmResetDto): Promise<void> {
    await this.auth.confirmPasswordReset(dto);
  }
}

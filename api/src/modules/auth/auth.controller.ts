import { Body, Controller, HttpCode, Post, Req, Res } from "@nestjs/common";
import { Request, Response } from "express";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { AccessTokenPayload, AuthSession } from "./auth.types";
import { AuthService } from "./auth.service";
import { ConfirmOverrideDto } from "./dto/confirm-override.dto";
import { LoginDto } from "./dto/login.dto";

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
}

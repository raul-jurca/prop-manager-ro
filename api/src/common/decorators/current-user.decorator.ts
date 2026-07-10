import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import { Request } from "express";
import { AccessTokenPayload } from "../../modules/auth/auth.types";

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AccessTokenPayload => {
    const request = ctx.switchToHttp().getRequest<Request & { user: AccessTokenPayload }>();
    return request.user;
  },
);

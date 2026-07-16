import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Request } from "express";
import { AccessTokenPayload } from "../../modules/auth/auth.types";
import { RequiredRule } from "../casl/ability.types";
import { CaslAbilityFactory } from "../casl/casl-ability.factory";
import { CHECK_ABILITIES_KEY } from "../decorators/check-abilities.decorator";

@Injectable()
export class AbilityGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly abilityFactory: CaslAbilityFactory,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const rules = this.reflector.getAllAndOverride<RequiredRule[] | undefined>(
      CHECK_ABILITIES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!rules || rules.length === 0) {
      return true;
    }
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AccessTokenPayload }>();
    if (!request.user) {
      throw new ForbiddenException({ code: "FORBIDDEN", message: "Not authorized." });
    }
    const ability = this.abilityFactory.createForUser(request.user);
    const allowed = rules.every((rule) => ability.can(rule.action, rule.subject));
    if (!allowed) {
      throw new ForbiddenException({ code: "FORBIDDEN", message: "Not authorized." });
    }
    return true;
  }
}

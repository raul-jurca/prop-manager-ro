import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable } from "rxjs";
import { Request } from "express";
import { AccessTokenPayload } from "../../modules/auth/auth.types";
import { runWithTenant, TenantStore } from "../../prisma/tenant-context";

@Injectable()
export class TenantInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AccessTokenPayload }>();
    const user = request.user;

    let store: TenantStore;
    if (!user) {
      // Public route (e.g. login, branding by-slug) — no tenant scoping applied.
      store = { organizationId: null, isSysAdmin: false, bypass: true };
    } else if (user.role === "SYSTEM_ADMINISTRATOR") {
      const requested =
        typeof request.query.organizationId === "string" ? request.query.organizationId : null;
      store = { organizationId: requested, isSysAdmin: true, bypass: requested === null };
    } else {
      store = { organizationId: user.organization_id, isSysAdmin: false, bypass: false };
    }

    return runWithTenant(store, () => next.handle());
  }
}

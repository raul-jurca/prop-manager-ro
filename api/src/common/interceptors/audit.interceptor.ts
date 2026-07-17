import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Request } from "express";
import { Observable, tap } from "rxjs";
import { AccessTokenPayload } from "../../modules/auth/auth.types";
import { PrismaService } from "../../prisma/prisma.service";

export const AUDIT_KEY = "audit";
export interface AuditMeta {
  action: string;
  entity: string;
}
export const Audit = (meta: AuditMeta): MethodDecorator & ClassDecorator =>
  SetMetadata(AUDIT_KEY, meta);

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.getAllAndOverride<AuditMeta | undefined>(AUDIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!meta) {
      return next.handle();
    }
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AccessTokenPayload }>();
    const user = request.user;

    return next.handle().pipe(
      tap((result) => {
        void this.prisma.auditLog.create({
          data: {
            organization_id: user?.organization_id ?? null,
            actor_id: user?.sub ?? null,
            action: meta.action,
            entity: meta.entity,
            entityId: this.extractId(result),
            ipAddress: request.ip ?? null,
            userAgent: request.headers["user-agent"] ?? null,
          },
        });
      }),
    );
  }

  private extractId(result: unknown): string | null {
    if (typeof result === "object" && result !== null && "id" in result) {
      const id = (result as { id: unknown }).id;
      return typeof id === "string" ? id : null;
    }
    return null;
  }
}

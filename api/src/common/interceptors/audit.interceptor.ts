import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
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
  /**
   * Opt-in: the handler returns its own `{ data: row }` envelope and that row is the audited
   * entity, so its id wins over the `:id` route param. Off by default so routes whose envelope
   * holds a different entity (e.g. OTA connect → OtaSync for listing `:id`) keep the route id.
   */
  enveloped?: boolean;
  /** Route param holding the audited entity's id when it is not `:id` (e.g. `photoId`). */
  idParam?: string;
}
export const Audit = (meta: AuditMeta): MethodDecorator & ClassDecorator =>
  SetMetadata(AUDIT_KEY, meta);

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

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
    const request = context.switchToHttp().getRequest<Request & { user?: AccessTokenPayload }>();
    const user = request.user;

    return next.handle().pipe(
      tap((result) => {
        // Fire-and-forget, but a Prisma query only runs once it is awaited/then-ed: a bare
        // `void create()` never executes. The catch both starts it and keeps a failed audit
        // write from surfacing as an unhandled rejection.
        this.prisma.auditLog
          .create({
            data: {
              organization_id: user?.organization_id ?? null,
              actor_id: user?.sub ?? null,
              action: meta.action,
              entity: meta.entity,
              entityId: this.extractId(result, meta) ?? this.routeId(request, meta),
              ipAddress: request.ip ?? null,
              userAgent: request.headers["user-agent"] ?? null,
            },
          })
          .catch((error: unknown) => {
            this.logger.error(`Audit write failed for ${meta.action}`, error);
          });
      }),
    );
  }

  /**
   * `:id` route param (or `meta.idParam`) — the entity a void-returning handler (delete,
   * mark-read, …) acted on.
   */
  private routeId(request: Request, meta: AuditMeta): string | null {
    const id: unknown = request.params?.[meta.idParam ?? "id"];
    return typeof id === "string" ? id : null;
  }

  /**
   * The acted-on entity's id: a top-level `result.id` (may be non-enumerable — see
   * `withAuditId` — so it is audited without appearing in the response body), or — for `enveloped` routes, which return
   * their own `{ data: row }` (this interceptor runs before EnvelopeInterceptor) — `result.data.id`.
   * A list payload (`{ data: [...] }`) carries no single id → null (the route id is used).
   */
  private extractId(result: unknown, meta: AuditMeta): string | null {
    const own = idOf(result);
    if (own !== null) {
      return own;
    }
    if (meta.enveloped && typeof result === "object" && result !== null && "data" in result) {
      return idOf(result.data);
    }
    return null;
  }
}

/**
 * Attaches `id` to a response object as a **non-enumerable** property: the audit interceptor
 * records it (`"id" in result`) while `JSON.stringify` leaves it out of the response body — for
 * routes whose wire shape has no id (e.g. `POST /files/presign-download`).
 */
export function withAuditId<T extends object>(value: T, id: string): T {
  return Object.defineProperty(value, "id", { value: id, enumerable: false });
}

function idOf(value: unknown): string | null {
  if (typeof value === "object" && value !== null && "id" in value) {
    return typeof value.id === "string" ? value.id : null;
  }
  return null;
}

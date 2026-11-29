import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { map, Observable } from "rxjs";

export const USE_ENVELOPE_KEY = "use_envelope";
export const UseEnvelope = (): MethodDecorator & ClassDecorator =>
  SetMetadata(USE_ENVELOPE_KEY, true);

@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const wrap = this.reflector.getAllAndOverride<boolean | undefined>(USE_ENVELOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!wrap) {
      return next.handle();
    }
    return next.handle().pipe(map((data: unknown) => ({ data })));
  }
}

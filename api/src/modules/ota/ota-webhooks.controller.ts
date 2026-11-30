import {
  Controller,
  HttpCode,
  Param,
  ParseEnumPipe,
  Post,
  RawBodyRequest,
  Req,
} from "@nestjs/common";
import { OtaPlatform } from "@prisma/client";
import { Request } from "express";
import { Public } from "../../common/decorators/public.decorator";
import { OtaWebhookSummary, OtaWebhooksService } from "./ota-webhooks.service";

/**
 * Inbound channel webhooks. Deliberate exception to "@Roles on every route" (api/CLAUDE.md §6):
 * the route is `@Public()` — authenticity is the adapter's signature check, and the organization
 * comes from the channel the event names. No `@Audit` either: the interceptor would write rows
 * without an organization, so the service writes them explicitly. The handler reads only the raw
 * body (`rawBody: true` in main.ts), never `@Body()`, so the global whitelist pipe cannot strip
 * adapter fields.
 */
@Controller("ota/webhooks")
export class OtaWebhooksController {
  constructor(private readonly webhooks: OtaWebhooksService) {}

  @Post(":platform")
  @Public()
  @HttpCode(200)
  async receive(
    @Param("platform", new ParseEnumPipe(OtaPlatform)) platform: OtaPlatform,
    @Req() req: RawBodyRequest<Request>,
  ): Promise<{ data: OtaWebhookSummary }> {
    const data = await this.webhooks.receive(platform, {
      rawBody: req.rawBody,
      headers: flattenHeaders(req.headers),
      ip: req.ip ?? null,
      userAgent: req.headers["user-agent"] ?? null,
    });
    return { data };
  }
}

/** Node headers (lower-cased, possibly repeated) → one string each (repeats joined by ", "). */
function flattenHeaders(headers: Request["headers"]): Record<string, string | undefined> {
  const flat: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(headers)) {
    flat[name] = Array.isArray(value) ? value.join(", ") : value;
  }
  return flat;
}

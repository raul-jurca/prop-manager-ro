import { RawBodyRequest } from "@nestjs/common";
import { OtaPlatform } from "@prisma/client";
import { Request } from "express";
import { IS_PUBLIC_KEY } from "../../common/decorators/public.decorator";
import { ROLES_KEY } from "../../common/decorators/roles.decorator";
import { AUDIT_KEY } from "../../common/interceptors/audit.interceptor";
import { OtaWebhooksController } from "./ota-webhooks.controller";
import { OtaWebhooksService } from "./ota-webhooks.service";

describe("OtaWebhooksController", () => {
  const webhooks = { receive: jest.fn() };
  const controller = new OtaWebhooksController(webhooks as unknown as OtaWebhooksService);
  const handler = OtaWebhooksController.prototype.receive;

  beforeEach(() => jest.resetAllMocks());

  it("is a public POST ota/webhooks/:platform with no roles and no @Audit", () => {
    expect(Reflect.getMetadata("path", OtaWebhooksController)).toBe("ota/webhooks");
    expect(Reflect.getMetadata("path", handler)).toBe(":platform");
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toBeUndefined();
    expect(Reflect.getMetadata(AUDIT_KEY, handler)).toBeUndefined();
  });

  it("hands the raw body, flattened headers, ip and user agent to the service", async () => {
    const summary = { received: 0 };
    webhooks.receive.mockResolvedValue(summary);
    const rawBody = Buffer.from('{"events":[]}');
    const req = {
      rawBody,
      ip: "10.0.0.1",
      headers: { "x-ota-signature": "t=1,v1=ab", "user-agent": "curl", "x-multi": ["a", "b"] },
    } as unknown as RawBodyRequest<Request>;

    expect(await controller.receive(OtaPlatform.Booking, req)).toEqual({ data: summary });
    expect(webhooks.receive).toHaveBeenCalledWith("Booking", {
      rawBody,
      headers: { "x-ota-signature": "t=1,v1=ab", "user-agent": "curl", "x-multi": "a, b" },
      ip: "10.0.0.1",
      userAgent: "curl",
    });
  });

  it("passes a missing rawBody through (the service answers 400)", async () => {
    webhooks.receive.mockResolvedValue({});
    await controller.receive(OtaPlatform.Booking, { headers: {} } as RawBodyRequest<Request>);
    expect(webhooks.receive).toHaveBeenCalledWith("Booking", {
      rawBody: undefined,
      headers: {},
      ip: null,
      userAgent: null,
    });
  });
});

import { CallHandler, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { lastValueFrom, of } from "rxjs";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditInterceptor, AuditMeta, withAuditId } from "./audit.interceptor";

function context(params: Record<string, string> = {}): ExecutionContext {
  const request = {
    params,
    user: { sub: "u1", organization_id: "org1" },
    ip: "127.0.0.1",
    headers: { "user-agent": "jest" },
  };
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function build(meta: AuditMeta | undefined, create: jest.Mock) {
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(meta) };
  const prisma = { auditLog: { create } };
  return new AuditInterceptor(
    reflector as unknown as Reflector,
    prisma as unknown as PrismaService,
  );
}

const handler = (value: unknown): CallHandler => ({ handle: () => of(value) });

describe("AuditInterceptor", () => {
  it("starts the audit write (Prisma queries are lazy) with the caller and result id", async () => {
    const catchFn = jest.fn();
    const create = jest.fn().mockReturnValue({ catch: catchFn });
    const interceptor = build({ action: "listing.update", entity: "Listing" }, create);

    await lastValueFrom(interceptor.intercept(context(), handler({ id: "l1" })));

    expect(create).toHaveBeenCalledWith({
      data: {
        organization_id: "org1",
        actor_id: "u1",
        action: "listing.update",
        entity: "Listing",
        entityId: "l1",
        ipAddress: "127.0.0.1",
        userAgent: "jest",
      },
    });
    // `.catch` is what actually dispatches a PrismaPromise.
    expect(catchFn).toHaveBeenCalled();
  });

  it("does not fail the request when the audit write rejects", async () => {
    const create = jest.fn().mockReturnValue(Promise.reject(new Error("db down")));
    const interceptor = build(
      { action: "notification.delete_read", entity: "Notification" },
      create,
    );

    await expect(
      lastValueFrom(interceptor.intercept(context(), handler(undefined))),
    ).resolves.toBeUndefined();
  });

  it("falls back to the :id route param when the handler returns no id", async () => {
    const create = jest.fn().mockReturnValue({ catch: jest.fn() });
    const interceptor = build({ action: "notification.delete", entity: "Notification" }, create);

    await lastValueFrom(interceptor.intercept(context({ id: "n1" }), handler(undefined)));

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ entityId: "n1" }) as unknown,
    });
  });

  it("skips handlers without @Audit metadata", async () => {
    const create = jest.fn();
    const interceptor = build(undefined, create);

    await lastValueFrom(interceptor.intercept(context(), handler({ id: "x" })));

    expect(create).not.toHaveBeenCalled();
  });

  it("reads the id from a { data: row } envelope returned by the handler", async () => {
    const create = jest.fn().mockReturnValue({ catch: jest.fn() });
    const interceptor = build(
      { action: "booking.create", entity: "Booking", enveloped: true },
      create,
    );

    await lastValueFrom(interceptor.intercept(context(), handler({ data: { id: "b1" } })));

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ entityId: "b1" }) as unknown,
    });
  });

  it("prefers the enveloped row id over the :id route param", async () => {
    const create = jest.fn().mockReturnValue({ catch: jest.fn() });
    const interceptor = build(
      { action: "booking.cancel", entity: "Booking", enveloped: true },
      create,
    );

    await lastValueFrom(
      interceptor.intercept(context({ id: "route-id" }), handler({ data: { id: "b2" } })),
    );

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ entityId: "b2" }) as unknown,
    });
  });

  it("keeps the :id route param for a { data } envelope unless the route opts in", async () => {
    const create = jest.fn().mockReturnValue({ catch: jest.fn() });
    const interceptor = build({ action: "ota.connect", entity: "OtaSync" }, create);

    await lastValueFrom(
      interceptor.intercept(context({ id: "listing-1" }), handler({ data: { id: "sync-1" } })),
    );

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ entityId: "listing-1" }) as unknown,
    });
  });

  it("ignores a { data: [...] } list payload and falls back to the route id or null", async () => {
    const create = jest.fn().mockReturnValue({ catch: jest.fn() });
    const interceptor = build({ action: "x.list", entity: "X", enveloped: true }, create);

    await lastValueFrom(
      interceptor.intercept(context({ id: "r1" }), handler({ data: [{ id: "a" }] })),
    );
    await lastValueFrom(interceptor.intercept(context(), handler({ data: [{ id: "a" }] })));

    expect(create).toHaveBeenNthCalledWith(1, {
      data: expect.objectContaining({ entityId: "r1" }) as unknown,
    });
    expect(create).toHaveBeenNthCalledWith(2, {
      data: expect.objectContaining({ entityId: null }) as unknown,
    });
  });

  it("reads the id from the route param named by idParam", async () => {
    const create = jest.fn().mockReturnValue({ catch: jest.fn() });
    const interceptor = build(
      { action: "listing.photo_delete", entity: "ListingPhoto", idParam: "photoId" },
      create,
    );

    await lastValueFrom(
      interceptor.intercept(context({ id: "l1", photoId: "p1" }), handler(undefined)),
    );

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ entityId: "p1" }) as unknown,
    });
  });

  it("audits a non-enumerable id from withAuditId that the response body leaves out", async () => {
    const create = jest.fn().mockReturnValue({ catch: jest.fn() });
    const interceptor = build({ action: "file.download", entity: "ListingDocument" }, create);
    const result = withAuditId({ url: "u", expiresAt: "e" }, "doc1");

    await lastValueFrom(interceptor.intercept(context(), handler(result)));

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ entityId: "doc1" }) as unknown,
    });
    expect(JSON.parse(JSON.stringify(result))).toEqual({ url: "u", expiresAt: "e" });
  });
});

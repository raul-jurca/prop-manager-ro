import { Role } from "@prisma/client";
import { CHECK_ABILITIES_KEY } from "../../common/decorators/check-abilities.decorator";
import { ROLES_KEY } from "../../common/decorators/roles.decorator";
import { AUDIT_KEY } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { MessagesController } from "./messages.controller";
import { MessagesService } from "./messages.service";

type Handler = keyof MessagesController;

function meta(handler: Handler, key: string): unknown {
  return Reflect.getMetadata(key, MessagesController.prototype[handler]);
}

describe("MessagesController metadata", () => {
  it("allows the org roles (not SYSTEM_ADMINISTRATOR / DEVELOPER) on every route", () => {
    expect(Reflect.getMetadata(ROLES_KEY, MessagesController)).toEqual([
      Role.ORG_ADMIN,
      Role.PUBLISHING_MANAGER,
      Role.AGENT,
      Role.OWNER,
    ]);
  });

  it.each<[Handler, string]>([
    ["listThreads", "read"],
    ["getThread", "read"],
    ["listMessages", "read"],
    ["startThread", "create"],
    ["sendMessage", "update"],
    ["markRead", "update"],
  ])("%s checks %s MessageThread", (h, action) => {
    expect(meta(h, CHECK_ABILITIES_KEY)).toEqual([{ action, subject: "MessageThread" }]);
  });

  it("audits the mutations only", () => {
    expect(meta("startThread", AUDIT_KEY)).toEqual({
      action: "message.thread_start",
      entity: "MessageThread",
      enveloped: true,
    });
    expect(meta("sendMessage", AUDIT_KEY)).toEqual({
      action: "message.send",
      entity: "Message",
      enveloped: true,
    });
    expect(meta("markRead", AUDIT_KEY)).toEqual({
      action: "message.mark_read",
      entity: "MessageThread",
    });
    for (const h of ["listThreads", "getThread", "listMessages"] as const) {
      expect(meta(h, AUDIT_KEY)).toBeUndefined();
    }
  });
});

describe("MessagesController", () => {
  const service = {
    listThreads: jest.fn(),
    getThread: jest.fn(),
    startThread: jest.fn(),
    listMessages: jest.fn(),
    sendMessage: jest.fn(),
    markRead: jest.fn(),
  };
  const controller = new MessagesController(service as unknown as MessagesService);
  const caller = { sub: "u1", role: Role.OWNER } as AccessTokenPayload;

  it("returns pages as-is and wraps single results in { data }", async () => {
    const page = { data: [], meta: { total: 0, page: 1, limit: 20, unread: 0 } };
    service.listThreads.mockResolvedValue(page);
    service.startThread.mockResolvedValue({ id: "t1" });
    service.sendMessage.mockResolvedValue({ id: "m1" });
    service.markRead.mockResolvedValue({ threadId: "t1", lastReadAt: "x" });

    expect(await controller.listThreads(caller, {} as never)).toBe(page);
    expect(await controller.startThread(caller, {} as never)).toEqual({
      data: { id: "t1" },
    });
    expect(await controller.sendMessage(caller, "t1", { body: "Hi" })).toEqual({
      data: { id: "m1" },
    });
    expect(service.sendMessage).toHaveBeenCalledWith(caller, "t1", { body: "Hi" });
    expect(await controller.markRead(caller, "t1")).toEqual({
      data: { threadId: "t1", lastReadAt: "x" },
    });
  });
});

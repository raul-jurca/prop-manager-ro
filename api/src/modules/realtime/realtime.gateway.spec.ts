import { WsException } from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import type { AccessTokenPayload } from "../auth/auth.types";
import { RealtimeGateway } from "./realtime.gateway";
import type { RealtimeService } from "./realtime.service";
import type { WsJwtGuard } from "./ws-jwt.guard";

const payload: AccessTokenPayload = {
  sub: "u1",
  email: "a@b.ro",
  role: "AGENT",
  organization_id: "org1",
  sid: "s1",
  type: "access",
  iat: 0,
  exp: 0,
};

function makeSocket(): Socket & {
  join: jest.Mock;
  disconnect: jest.Mock;
  emit: jest.Mock;
  data: Record<string, unknown>;
} {
  return {
    id: "c1",
    data: {},
    join: jest.fn(),
    disconnect: jest.fn(),
    emit: jest.fn(),
  } as unknown as Socket & {
    join: jest.Mock;
    disconnect: jest.Mock;
    emit: jest.Mock;
    data: Record<string, unknown>;
  };
}

describe("RealtimeGateway", () => {
  let gateway: RealtimeGateway;
  let realtime: { setServer: jest.Mock };
  let guard: { authenticate: jest.Mock; isSessionActive: jest.Mock };

  beforeEach(() => {
    realtime = { setServer: jest.fn() };
    guard = { authenticate: jest.fn(), isSessionActive: jest.fn().mockResolvedValue(true) };
    gateway = new RealtimeGateway(
      guard as unknown as WsJwtGuard,
      realtime as unknown as RealtimeService,
    );
  });

  it("afterInit binds the Socket.io server to RealtimeService", () => {
    const server = {} as Server;
    gateway.afterInit(server);
    expect(realtime.setServer).toHaveBeenCalledWith(server);
  });

  it("joins the user, session and org rooms on an authenticated connection", async () => {
    guard.authenticate.mockResolvedValue(payload);
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.join).toHaveBeenCalledTimes(1);
    expect(client.join).toHaveBeenCalledWith(["user:u1", "session:s1", "org:org1"]);
    expect(client.disconnect).not.toHaveBeenCalled();
    expect(client.data.user).toEqual(payload);
  });

  it("joins the system room (and no org room) for a SYSTEM_ADMINISTRATOR", async () => {
    guard.authenticate.mockResolvedValue({
      ...payload,
      role: "SYSTEM_ADMINISTRATOR",
      organization_id: null,
    });
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.join).toHaveBeenCalledWith(["user:u1", "session:s1", "system"]);
  });

  it("does not join the system room for other roles", async () => {
    guard.authenticate.mockResolvedValue({ ...payload, role: "ORG_ADMIN" });
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.join).toHaveBeenCalledWith(["user:u1", "session:s1", "org:org1"]);
  });

  it("emits UNAUTHENTICATED, disconnects and joins no room on an auth failure", async () => {
    guard.authenticate.mockRejectedValue(new WsException("UNAUTHENTICATED"));
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.emit).toHaveBeenCalledWith("error", { message: "UNAUTHENTICATED" });
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.join).not.toHaveBeenCalled();
  });

  it("emits SESSION_TERMINATED before disconnecting a terminated session", async () => {
    guard.authenticate.mockRejectedValue(new WsException("SESSION_TERMINATED"));
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.emit).toHaveBeenCalledWith("error", { message: "SESSION_TERMINATED" });
    expect(client.emit.mock.invocationCallOrder[0]).toBeLessThan(
      client.disconnect.mock.invocationCallOrder[0],
    );
    expect(client.join).not.toHaveBeenCalled();
  });

  it("re-checks the session after joining and drops a socket whose session ended meanwhile", async () => {
    guard.authenticate.mockResolvedValue(payload);
    guard.isSessionActive.mockResolvedValue(false);
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(guard.isSessionActive).toHaveBeenCalledWith("s1");
    expect(client.join.mock.invocationCallOrder[0]).toBeLessThan(
      guard.isSessionActive.mock.invocationCallOrder[0],
    );
    expect(client.emit).toHaveBeenCalledWith("error", { message: "SESSION_TERMINATED" });
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it("falls back to UNAUTHENTICATED for an unexpected error", async () => {
    guard.authenticate.mockRejectedValue(new Error("db down"));
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.emit).toHaveBeenCalledWith("error", { message: "UNAUTHENTICATED" });
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });
});

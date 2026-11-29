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
  let guard: { authenticate: jest.Mock };

  beforeEach(() => {
    realtime = { setServer: jest.fn() };
    guard = { authenticate: jest.fn() };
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

  it("joins user + org rooms on an authenticated connection", async () => {
    guard.authenticate.mockResolvedValue(payload);
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.join).toHaveBeenCalledWith("user:u1");
    expect(client.join).toHaveBeenCalledWith("org:org1");
    expect(client.disconnect).not.toHaveBeenCalled();
    expect(client.data.user).toEqual(payload);
  });

  it("joins only the user room when the token has no organization", async () => {
    guard.authenticate.mockResolvedValue({ ...payload, organization_id: null });
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.join).toHaveBeenCalledWith("user:u1");
    expect(client.join).toHaveBeenCalledTimes(1);
  });

  it("disconnects an unauthenticated socket and joins no room", async () => {
    guard.authenticate.mockRejectedValue(new Error("nope"));
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.join).not.toHaveBeenCalled();
  });
});

import type { ExecutionContext } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { JwtService } from "@nestjs/jwt";
import { WsException } from "@nestjs/websockets";
import type { Socket } from "socket.io";
import type { SessionService } from "../auth/session.service";
import type { AccessTokenPayload } from "../auth/auth.types";
import { WsJwtGuard } from "./ws-jwt.guard";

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

function makeClient(auth: Record<string, unknown>, headers: Record<string, unknown> = {}): Socket {
  return { handshake: { auth, headers } } as unknown as Socket;
}

describe("WsJwtGuard", () => {
  let jwt: { verifyAsync: jest.Mock };
  let config: { getOrThrow: jest.Mock };
  let sessions: { isActive: jest.Mock };
  let guard: WsJwtGuard;

  beforeEach(() => {
    jwt = { verifyAsync: jest.fn() };
    config = { getOrThrow: jest.fn().mockReturnValue("access-secret") };
    sessions = { isActive: jest.fn().mockResolvedValue({ id: "s1" }) };
    guard = new WsJwtGuard(
      jwt as unknown as JwtService,
      config as unknown as ConfigService,
      sessions as unknown as SessionService,
    );
  });

  async function rejection(client: Socket): Promise<WsException> {
    const error: unknown = await guard.authenticate(client).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WsException);
    return error as WsException;
  }

  it("verifies auth.token with JWT_ACCESS_SECRET and returns the payload", async () => {
    jwt.verifyAsync.mockResolvedValue(payload);
    const result = await guard.authenticate(makeClient({ token: "good.token" }));
    expect(config.getOrThrow).toHaveBeenCalledWith("JWT_ACCESS_SECRET");
    expect(jwt.verifyAsync).toHaveBeenCalledWith("good.token", { secret: "access-secret" });
    expect(result).toEqual(payload);
  });

  it("requires the token's session (sid) to be active", async () => {
    jwt.verifyAsync.mockResolvedValue(payload);
    await guard.authenticate(makeClient({ token: "good.token" }));
    expect(sessions.isActive).toHaveBeenCalledWith("s1");
  });

  it("rejects with SESSION_TERMINATED when the session is inactive or missing", async () => {
    jwt.verifyAsync.mockResolvedValue(payload);
    sessions.isActive.mockResolvedValue(null);
    const error = await rejection(makeClient({ token: "good.token" }));
    expect(error.getError()).toBe("SESSION_TERMINATED");
  });

  it("strips a Bearer prefix from auth.token", async () => {
    jwt.verifyAsync.mockResolvedValue(payload);
    await guard.authenticate(makeClient({ token: "Bearer good.token" }));
    expect(jwt.verifyAsync).toHaveBeenCalledWith("good.token", { secret: "access-secret" });
  });

  it("falls back to the Authorization handshake header", async () => {
    jwt.verifyAsync.mockResolvedValue(payload);
    await guard.authenticate(makeClient({}, { authorization: "Bearer hdr.token" }));
    expect(jwt.verifyAsync).toHaveBeenCalledWith("hdr.token", { secret: "access-secret" });
  });

  it("throws WsException UNAUTHENTICATED when no token is present", async () => {
    const error = await rejection(makeClient({}));
    expect(error.getError()).toBe("UNAUTHENTICATED");
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
    expect(sessions.isActive).not.toHaveBeenCalled();
  });

  it("throws WsException when the token fails verification", async () => {
    jwt.verifyAsync.mockRejectedValue(new Error("bad signature"));
    const error = await rejection(makeClient({ token: "bad" }));
    expect(error.getError()).toBe("UNAUTHENTICATED");
    expect(sessions.isActive).not.toHaveBeenCalled();
  });

  it("throws WsException when the token type is not 'access'", async () => {
    jwt.verifyAsync.mockResolvedValue({ ...payload, type: "refresh" });
    await expect(guard.authenticate(makeClient({ token: "refresh.token" }))).rejects.toBeInstanceOf(
      WsException,
    );
  });

  it("canActivate attaches the user to client.data and returns true", async () => {
    jwt.verifyAsync.mockResolvedValue(payload);
    const client = makeClient({ token: "good.token" });
    (client as unknown as { data: Record<string, unknown> }).data = {};
    const context = {
      switchToWs: () => ({ getClient: () => client }),
    } as unknown as ExecutionContext;

    const ok = await guard.canActivate(context);

    expect(ok).toBe(true);
    expect((client as unknown as { data: { user: AccessTokenPayload } }).data.user).toEqual(
      payload,
    );
  });
});

import type { Server } from "socket.io";
import { MessageNewPayload, RealtimeService } from "./realtime.service";

describe("RealtimeService", () => {
  let service: RealtimeService;
  let emit: jest.Mock;
  let to: jest.Mock;
  let inRoom: jest.Mock;
  let disconnectSockets: jest.Mock;

  beforeEach(() => {
    emit = jest.fn();
    to = jest.fn().mockReturnValue({ emit });
    disconnectSockets = jest.fn();
    inRoom = jest.fn().mockReturnValue({ disconnectSockets });
    service = new RealtimeService();
    service.setServer({ to, in: inRoom } as unknown as Server);
  });

  const ref = { sessionId: "s1", userId: "u1", organizationId: "org1" };

  it("emitToUser targets the user room with the raw event/payload", () => {
    service.emitToUser("u1", "custom:event", { a: 1 });
    expect(to).toHaveBeenCalledWith("user:u1");
    expect(emit).toHaveBeenCalledWith("custom:event", { a: 1 });
  });

  it("emitToOrg targets the org room with the raw event/payload", () => {
    service.emitToOrg("org1", "custom:event", { b: 2 });
    expect(to).toHaveBeenCalledWith("org:org1");
    expect(emit).toHaveBeenCalledWith("custom:event", { b: 2 });
  });

  it("emitBookingChanged emits booking:changed to the org room", () => {
    const payload = { bookingId: "b1", propertyId: "p1", action: "created" as const };
    service.emitBookingChanged("org1", payload);
    expect(to).toHaveBeenCalledWith("org:org1");
    expect(emit).toHaveBeenCalledWith("booking:changed", payload);
  });

  it("emitMessageNew emits message:new to every participant once", () => {
    const payload = { threadId: "t1", message: { id: "m1" } } as unknown as MessageNewPayload;
    service.emitMessageNew(["u1", "u2", "u1"], payload);
    expect(to.mock.calls).toEqual([["user:u1"], ["user:u2"]]);
    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenCalledWith("message:new", payload);
  });

  it("emitMessageRead emits message:read to the reader only", () => {
    const payload = { threadId: "t1", userId: "u1", lastReadAt: "2026-01-01T00:00:00.000Z" };
    service.emitMessageRead("u1", payload);
    expect(to).toHaveBeenCalledWith("user:u1");
    expect(emit).toHaveBeenCalledWith("message:read", payload);
  });

  it("emitToSystem targets the system room", () => {
    service.emitToSystem("custom:event", { c: 3 });
    expect(to).toHaveBeenCalledWith("system");
    expect(emit).toHaveBeenCalledWith("custom:event", { c: 3 });
  });

  it("disconnectSession force-closes the sockets of the session room", () => {
    service.disconnectSession("s1");
    expect(inRoom).toHaveBeenCalledWith("session:s1");
    expect(disconnectSockets).toHaveBeenCalledWith(true);
  });

  it("emitSessionTerminated emits to the user room, then drops the session's sockets", () => {
    const data = { sessionId: "s1", reason: "PASSWORD_RESET" as const };
    service.emitSessionTerminated("u1", data);
    expect(to).toHaveBeenCalledWith("user:u1");
    expect(emit).toHaveBeenCalledWith("session:terminated", data);
    expect(inRoom).toHaveBeenCalledWith("session:s1");
    expect(emit.mock.invocationCallOrder[0]).toBeLessThan(
      disconnectSockets.mock.invocationCallOrder[0],
    );
  });

  it("emitSessionStarted emits an active session:updated to the system room", () => {
    service.emitSessionStarted(ref);
    expect(to).toHaveBeenCalledWith("system");
    expect(emit).toHaveBeenCalledWith("session:updated", { ...ref, isActive: true });
    expect(disconnectSockets).not.toHaveBeenCalled();
  });

  it("emitSessionEnded emits session:terminated + an inactive session:updated", () => {
    service.emitSessionEnded(ref, "OVERRIDDEN");
    expect(to).toHaveBeenCalledWith("user:u1");
    expect(emit).toHaveBeenCalledWith("session:terminated", {
      sessionId: "s1",
      reason: "OVERRIDDEN",
    });
    expect(disconnectSockets).toHaveBeenCalledWith(true);
    expect(to).toHaveBeenCalledWith("system");
    expect(emit).toHaveBeenCalledWith("session:updated", { ...ref, isActive: false });
  });

  it("emitNotificationNew emits notification:new to the user room", () => {
    const notif = { id: "n1", title: "Hi" };
    service.emitNotificationNew("u1", notif);
    expect(to).toHaveBeenCalledWith("user:u1");
    expect(emit).toHaveBeenCalledWith("notification:new", notif);
  });

  it("emitListingStatusChanged emits listing:status-changed to the org room", () => {
    const data = { listingId: "l1", from: "PENDING_APPROVAL", to: "APPROVED" };
    service.emitListingStatusChanged("org1", data);
    expect(to).toHaveBeenCalledWith("org:org1");
    expect(emit).toHaveBeenCalledWith("listing:status-changed", data);
  });

  it("emitSessionUpdated emits to the system room for the system scope", () => {
    const session = { ...ref, isActive: true };
    service.emitSessionUpdated({ system: true }, session);
    expect(to).toHaveBeenCalledWith("system");
    expect(emit).toHaveBeenCalledWith("session:updated", session);
  });

  it("emitSessionUpdated emits to the org room when organizationId is given", () => {
    const session = { ...ref, isActive: true };
    service.emitSessionUpdated({ organizationId: "org1" }, session);
    expect(to).toHaveBeenCalledWith("org:org1");
    expect(emit).toHaveBeenCalledWith("session:updated", session);
  });

  it("emitSessionUpdated emits to the user room when only userId is given", () => {
    const session = { ...ref, isActive: false };
    service.emitSessionUpdated({ userId: "u1" }, session);
    expect(to).toHaveBeenCalledWith("user:u1");
    expect(emit).toHaveBeenCalledWith("session:updated", session);
  });

  it("emitUserCountChanged emits org:user-count-changed to the org room", () => {
    const data = { organizationId: "org1", currentUserCount: 5, maxUsers: 100 };
    service.emitUserCountChanged("org1", data);
    expect(to).toHaveBeenCalledWith("org:org1");
    expect(emit).toHaveBeenCalledWith("org:user-count-changed", data);
  });

  it("emitOtaSyncState emits ota:sync-state to the org room", () => {
    const sync = { id: "o1", state: "SYNCED" };
    service.emitOtaSyncState("org1", sync);
    expect(to).toHaveBeenCalledWith("org:org1");
    expect(emit).toHaveBeenCalledWith("ota:sync-state", sync);
  });

  it("no-ops (does not throw) when the server has not been bound yet", () => {
    const unbound = new RealtimeService();
    expect(() => unbound.emitToUser("u1", "x", {})).not.toThrow();
    expect(() => unbound.emitToOrg("org1", "x", {})).not.toThrow();
    expect(() => unbound.disconnectSession("s1")).not.toThrow();
    expect(() => unbound.emitSessionEnded(ref, "LOGOUT")).not.toThrow();
  });
});

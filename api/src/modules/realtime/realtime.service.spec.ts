import type { Server } from "socket.io";
import { RealtimeService } from "./realtime.service";

describe("RealtimeService", () => {
  let service: RealtimeService;
  let emit: jest.Mock;
  let to: jest.Mock;

  beforeEach(() => {
    emit = jest.fn();
    to = jest.fn().mockReturnValue({ emit });
    service = new RealtimeService();
    service.setServer({ to } as unknown as Server);
  });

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

  it("emitSessionTerminated emits session:terminated to the user room", () => {
    const data = { sessionId: "s1", reason: "OVERRIDDEN" as const };
    service.emitSessionTerminated("u1", data);
    expect(to).toHaveBeenCalledWith("user:u1");
    expect(emit).toHaveBeenCalledWith("session:terminated", data);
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

  it("emitSessionUpdated emits to the org room when organizationId is given", () => {
    const session = { id: "s1" };
    service.emitSessionUpdated({ organizationId: "org1" }, session);
    expect(to).toHaveBeenCalledWith("org:org1");
    expect(emit).toHaveBeenCalledWith("session:updated", session);
  });

  it("emitSessionUpdated emits to the user room when only userId is given", () => {
    const session = { id: "s1" };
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
  });
});

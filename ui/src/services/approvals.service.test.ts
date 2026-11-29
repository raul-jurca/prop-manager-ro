import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { approvalsService } = await import("@/services/approvals.service");

const BASE = "http://localhost:7003/api";

describe("approvalsService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(200, {})));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("getQueue GETs /approvals/queue", async () => {
    const queue = [{ id: "l1", agent_name: "Maria", property: { id: "p1" } }];
    fetchMock.mockResolvedValueOnce(jsonResponse(200, queue));

    await expect(approvalsService.getQueue()).resolves.toEqual(queue);
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/approvals/queue`,
      method: "GET",
      body: undefined,
    });
  });

  it.each([
    ["approve", () => approvalsService.approve("l1"), "approve", {}],
    ["publish", () => approvalsService.publish("l1"), "publish", {}],
    [
      "returnToAgent",
      () => approvalsService.returnToAgent("l1", "Photos are too dark, please retake"),
      "return",
      { reason: "Photos are too dark, please retake" },
    ],
    [
      "suspend",
      () => approvalsService.suspend("l1", "Owner request"),
      "suspend",
      { reason: "Owner request" },
    ],
  ])("%s POSTs /approvals/:id/%s", async (_name, call, action, body) => {
    await call();

    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/approvals/l1/${action}`,
      method: "POST",
      body,
    });
  });
});

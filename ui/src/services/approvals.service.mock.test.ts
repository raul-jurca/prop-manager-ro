import { describe, expect, it, vi } from "vitest";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { approvalsService } = await import("@/services/approvals.service");
const { listings } = await import("@/data/mockData");

describe("approvalsService (mock mode)", () => {
  it("getQueue lists READY_FOR_APPROVAL and PENDING_APPROVAL listings with property and agent", async () => {
    const queue = await approvalsService.getQueue();

    expect(queue.map((q) => q.id)).toEqual(["list-2", "list-5"]);
    expect(queue[0]).toMatchObject({
      agent_name: "Maria Ionescu",
      property: { id: "prop-2", name: expect.any(String) as string },
    });
  });

  it("approve moves the mock listing to APPROVED and out of the queue", async () => {
    await approvalsService.approve("list-2");

    expect(listings.find((l) => l.id === "list-2")?.status).toBe("APPROVED");
    const queue = await approvalsService.getQueue();
    expect(queue.map((q) => q.id)).toEqual(["list-5"]);
  });

  it("returnToAgent stores the reason", async () => {
    const reason = "Bedroom photos are too dark, please retake";
    await approvalsService.returnToAgent("list-5", reason);

    expect(listings.find((l) => l.id === "list-5")).toMatchObject({
      status: "RETURNED_TO_AGENT",
      return_reason: reason,
    });
  });
});

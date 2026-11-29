import { describe, expect, it, vi } from "vitest";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { listingsService } = await import("@/services/listings.service");
const { listings } = await import("@/data/mockData");

describe("listingsService (mock mode)", () => {
  it("getById returns the listing with empty detail fields, demo pricing and the agent name", async () => {
    const detail = await listingsService.getById("list-1");

    expect(detail).toMatchObject({
      id: "list-1",
      assigned_agent_name: "Maria Ionescu",
      photos: [],
      documents: [],
      amenities: [],
      pricing: { defaultPrice: 189, currency: "RON" },
      calendarBlocks: [],
    });
    expect((await listingsService.getById("list-3")).pricing).toBeNull();
  });

  it("getAll enriches list items with the agent and owner names", async () => {
    const items = await listingsService.getAll("org-1");

    expect(items.find((l) => l.id === "list-1")).toMatchObject({
      assigned_agent_name: "Maria Ionescu",
      owner_name: "Andrei Popescu",
    });
  });

  it("getChecklist returns the 7 canonical ids, only general done", async () => {
    const items = await listingsService.getChecklist("list-3");

    expect(items.map((i) => i.id)).toEqual([
      "general",
      "photos",
      "amenities",
      "pricing",
      "rules",
      "calendar",
      "documents",
    ]);
    expect(items.filter((i) => i.done).map((i) => i.id)).toEqual(["general"]);
  });

  it("submitForApproval sets PENDING_APPROVAL", async () => {
    await listingsService.submitForApproval("list-3");

    expect(listings.find((l) => l.id === "list-3")?.status).toBe("PENDING_APPROVAL");
  });
});

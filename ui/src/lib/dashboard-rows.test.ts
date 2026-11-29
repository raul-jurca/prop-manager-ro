import { describe, expect, it } from "vitest";
import {
  buildAgentRows,
  buildOwnerRows,
  canSendForApproval,
  checklistPercent,
  countAgentRows,
  countLiveListings,
  currentMonthRange,
  DEMO_OWNER_STATS,
} from "@/lib/dashboard-rows";
import type { Listing, ListingStatus } from "@/types/listing.types";
import type { Property } from "@/types/property.types";

function property(id: string, owner_id: string, name = `Name ${id}`): Property {
  return {
    id,
    name,
    address: "Str. 1",
    city: `City ${id}`,
    county: "Cluj",
    owner_id,
    organization_id: "org-1",
    status: "ACTIVE",
    thumbnail_url: "",
    property_type: "Apartament",
    rooms: 1,
    bathrooms: 1,
    max_guests: 2,
    floor_area: 40,
  };
}

function listing(
  id: string,
  property_id: string,
  status: ListingStatus,
  assigned_agent_id = "agent-1",
): Listing {
  return {
    id,
    property_id,
    title: `Title ${id}`,
    status,
    assigned_agent_id,
    updated_at: "2026-11-01",
    ota_platforms: [],
  };
}

describe("buildOwnerRows", () => {
  const properties = [property("prop-1", "owner-1"), property("prop-2", "owner-2")];

  it("keeps only the owner's properties with the first listing's status", () => {
    const listings = [
      listing("l1", "prop-1", "LIVE"),
      listing("l2", "prop-1", "READY_FOR_APPROVAL"),
      listing("l3", "prop-2", "IN_PROGRESS"),
    ];
    const rows = buildOwnerRows(properties, listings, "owner-1");
    expect(rows).toEqual([
      {
        id: "prop-1",
        name: "Name prop-1",
        city: "City prop-1",
        listingStatus: "LIVE",
        occupancy: null,
        revenue: null,
      },
    ]);
  });

  it("defaults the status to DRAFT for a property without listings", () => {
    expect(buildOwnerRows(properties, [], "owner-1")[0].listingStatus).toBe("DRAFT");
  });

  it("fills occupancy and revenue from the demo stats (0 when unknown)", () => {
    const rows = buildOwnerRows(
      [...properties, property("prop-9", "owner-1")],
      [],
      "owner-1",
      DEMO_OWNER_STATS,
    );
    expect(rows.map((r) => [r.id, r.occupancy, r.revenue])).toEqual([
      ["prop-1", 86, 6240],
      ["prop-9", 0, 0],
    ]);
  });
});

describe("countLiveListings", () => {
  it("counts LIVE listings on the given properties only", () => {
    const listings = [
      listing("l1", "prop-1", "LIVE"),
      listing("l2", "prop-1", "APPROVED"),
      listing("l3", "prop-2", "LIVE"),
    ];
    expect(countLiveListings(listings, new Set(["prop-1"]))).toBe(1);
  });
});

describe("currentMonthRange", () => {
  it("spans the local month from the 1st to today as date-only strings", () => {
    expect(currentMonthRange(new Date(2026, 10, 29, 15, 30))).toEqual({
      from: "2026-11-01",
      to: "2026-11-29",
    });
  });

  it("uses the local date just after midnight on the 1st", () => {
    expect(currentMonthRange(new Date(2026, 11, 1, 0, 30))).toEqual({
      from: "2026-12-01",
      to: "2026-12-01",
    });
  });
});

describe("checklistPercent", () => {
  it("rounds done / total", () => {
    const items = [
      { id: "a", label: "A", done: true },
      { id: "b", label: "B", done: false },
      { id: "c", label: "C", done: true },
    ];
    expect(checklistPercent(items)).toBe(67);
  });

  it("is 0 for an empty checklist", () => {
    expect(checklistPercent([])).toBe(0);
  });
});

describe("buildAgentRows", () => {
  const properties = [property("prop-1", "owner-1", "Vila")];

  it("keeps the agent's listings with property name and city, else the title", () => {
    const listings = [
      listing("l1", "prop-1", "LIVE"),
      listing("l2", "prop-missing", "LIVE"),
      listing("l3", "prop-1", "LIVE", "agent-2"),
    ];
    const rows = buildAgentRows(listings, properties, "agent-1", {});
    expect(rows.map((r) => [r.id, r.propertyName, r.propertyCity])).toEqual([
      ["l1", "Vila", "City prop-1"],
      ["l2", "Title l2", ""],
    ]);
  });

  it("uses the checklist % for statuses in work and 100 for later ones", () => {
    const listings = [
      listing("l1", "prop-1", "IN_PROGRESS"),
      listing("l2", "prop-1", "RETURNED_TO_AGENT"),
      listing("l3", "prop-1", "DRAFT"),
      listing("l4", "prop-1", "PENDING_APPROVAL"),
    ];
    const rows = buildAgentRows(listings, properties, "agent-1", { l1: 43, l2: 100, l4: 10 });
    expect(rows.map((r) => r.checklistProgress)).toEqual([43, 100, null, 100]);
  });
});

describe("countAgentRows", () => {
  it("derives the KPI counts from the rows", () => {
    const rows = buildAgentRows(
      [
        listing("l1", "p", "IN_PROGRESS"),
        listing("l2", "p", "DRAFT"),
        listing("l3", "p", "READY_FOR_APPROVAL"),
        listing("l4", "p", "PENDING_APPROVAL"),
        listing("l5", "p", "RETURNED_TO_AGENT"),
        listing("l6", "p", "LIVE"),
      ],
      [],
      "agent-1",
      {},
    );
    expect(countAgentRows(rows)).toEqual({ inProgress: 3, pending: 1, returned: 1 });
  });
});

describe("canSendForApproval", () => {
  const row = (status: ListingStatus, checklistProgress: number | null) => ({
    id: "l",
    propertyName: "P",
    propertyCity: "C",
    status,
    checklistProgress,
    updatedAt: "2026-11-01",
  });

  it("needs a sendable status and a complete checklist", () => {
    expect(canSendForApproval(row("IN_PROGRESS", 100))).toBe(true);
    expect(canSendForApproval(row("READY_FOR_APPROVAL", 100))).toBe(true);
    expect(canSendForApproval(row("IN_PROGRESS", 86))).toBe(false);
    expect(canSendForApproval(row("IN_PROGRESS", null))).toBe(false);
    expect(canSendForApproval(row("PENDING_APPROVAL", 100))).toBe(false);
  });
});

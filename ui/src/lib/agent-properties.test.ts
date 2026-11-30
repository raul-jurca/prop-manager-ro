import { describe, expect, it } from "vitest";
import { buildAgentPropertyRows, checklistListingIds } from "@/lib/agent-properties";
import { agentChecklistProgress, latestListingByProperty } from "@/lib/dashboard-rows";
import type { Listing, ListingStatus } from "@/types/listing.types";
import type { Property } from "@/types/property.types";

function property(id: string): Property {
  return {
    id,
    name: `Name ${id}`,
    address: "Str. 1",
    city: "Cluj-Napoca",
    county: "Cluj",
    owner_id: "owner-1",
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

function listing(over: Partial<Listing> & Pick<Listing, "id" | "property_id">): Listing {
  return {
    title: `Title ${over.id}`,
    status: "IN_PROGRESS" as ListingStatus,
    assigned_agent_id: "agent-1",
    updated_at: "2026-11-01T10:00:00.000Z",
    ota_platforms: [],
    owner_name: "Ana Pop",
    ...over,
  };
}

const ids = (rows: { property: Property }[]) => rows.map((r) => r.property.id);

describe("latestListingByProperty", () => {
  it("keeps the most recently updated listing per property", () => {
    const latest = latestListingByProperty([
      listing({ id: "a", property_id: "p1", updated_at: "2026-11-01T10:00:00.000Z" }),
      listing({ id: "b", property_id: "p1", updated_at: "2026-11-03T10:00:00.000Z" }),
      listing({ id: "c", property_id: "p2" }),
    ]);
    expect(latest.get("p1")?.id).toBe("b");
    expect(latest.get("p2")?.id).toBe("c");
  });
});

describe("buildAgentPropertyRows", () => {
  const properties = [property("p1"), property("p2"), property("p3")];

  it("keeps only properties with a listing assigned to the agent", () => {
    const rows = buildAgentPropertyRows(
      properties,
      [
        listing({ id: "a", property_id: "p1" }),
        listing({ id: "b", property_id: "p2", assigned_agent_id: "agent-2" }),
      ],
      "agent-1",
    );
    expect(ids(rows)).toEqual(["p1"]);
  });

  it("uses the most recent assigned listing, ignoring newer ones of other agents", () => {
    const rows = buildAgentPropertyRows(
      properties,
      [
        listing({ id: "old", property_id: "p1", updated_at: "2026-10-01T00:00:00.000Z" }),
        listing({ id: "new", property_id: "p1", updated_at: "2026-11-05T00:00:00.000Z" }),
        listing({
          id: "other",
          property_id: "p1",
          assigned_agent_id: "agent-2",
          updated_at: "2026-11-20T00:00:00.000Z",
        }),
      ],
      "agent-1",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].listing.id).toBe("new");
    expect(rows[0].lastActivity).toBe("2026-11-05T00:00:00.000Z");
  });

  it("sorts returned first, then in progress, then the rest; ties by latest activity", () => {
    const rows = buildAgentPropertyRows(
      [...properties, property("p4")],
      [
        listing({ id: "a", property_id: "p1", status: "LIVE" }),
        listing({ id: "b", property_id: "p2", status: "RETURNED_TO_AGENT" }),
        listing({
          id: "c",
          property_id: "p3",
          status: "IN_PROGRESS",
          updated_at: "2026-11-01T00:00:00.000Z",
        }),
        listing({
          id: "d",
          property_id: "p4",
          status: "IN_PROGRESS",
          updated_at: "2026-11-09T00:00:00.000Z",
        }),
      ],
      "agent-1",
    );
    expect(ids(rows)).toEqual(["p2", "p4", "p3", "p1"]);
  });

  it("takes the owner name from the listing, null when missing or blank", () => {
    const rows = buildAgentPropertyRows(
      properties,
      [
        listing({ id: "a", property_id: "p1", owner_name: "Ana Pop" }),
        listing({ id: "b", property_id: "p2", owner_name: undefined }),
        listing({ id: "c", property_id: "p3", owner_name: "  " }),
      ],
      "agent-1",
    );
    const owners = Object.fromEntries(rows.map((r) => [r.property.id, r.ownerName]));
    expect(owners).toEqual({ p1: "Ana Pop", p2: null, p3: null });
  });

  it("returns no rows without listings", () => {
    expect(buildAgentPropertyRows(properties, [], "agent-1")).toEqual([]);
  });
});

describe("checklist helpers", () => {
  const rows = buildAgentPropertyRows(
    [property("p1"), property("p2"), property("p3")],
    [
      listing({ id: "a", property_id: "p1", status: "IN_PROGRESS" }),
      listing({ id: "b", property_id: "p2", status: "RETURNED_TO_AGENT" }),
      listing({ id: "c", property_id: "p3", status: "READY_FOR_APPROVAL" }),
    ],
    "agent-1",
  );

  it("fetches the checklist of listings still in work only", () => {
    expect(checklistListingIds(rows).sort()).toEqual(["a", "b"]);
  });

  it("shows the fetched % in work (null until loaded), 100 after the submit gate", () => {
    const byId = Object.fromEntries(rows.map((r) => [r.listing.id, r.listing]));
    expect(agentChecklistProgress(byId.a, { a: 43 })).toBe(43);
    expect(agentChecklistProgress(byId.b, {})).toBeNull();
    expect(agentChecklistProgress(byId.c, {})).toBe(100);
  });
});

import {
  toListingDetailResponse,
  toListingListItem,
  toListingResponse,
  toPersonName,
} from "./listing.mapper";

const base = {
  id: "list_1",
  property_id: "prop_1",
  title: "Cozy studio",
  status: "IN_PROGRESS" as const,
  assigned_agent_id: "user_agent",
  updated_at: new Date("2026-07-09T10:00:00.000Z"),
  otaPlatforms: ["Booking", "Airbnb"] as const,
  returnReason: null,
};

describe("listing.mapper", () => {
  it("maps camelCase Prisma fields to the snake_case wire shape", () => {
    expect(toListingResponse({ ...base })).toEqual({
      id: "list_1",
      property_id: "prop_1",
      title: "Cozy studio",
      status: "IN_PROGRESS",
      assigned_agent_id: "user_agent",
      updated_at: "2026-07-09T10:00:00.000Z",
      ota_platforms: ["Booking", "Airbnb"],
    });
  });

  it("includes return_reason only when present", () => {
    expect(toListingResponse({ ...base }).return_reason).toBeUndefined();
    expect(toListingResponse({ ...base, returnReason: "Fix the photos" }).return_reason).toBe(
      "Fix the photos",
    );
  });

  it("detail response carries relations", () => {
    const detail = toListingDetailResponse({
      ...base,
      assignedAgent: { firstName: "Aria", lastName: "Agent" },
      description: "A bright studio",
      houseRules: "No smoking",
      defaultAvailability: "available",
      checkinInfo: "Lockbox at the door",
      checkinDays: ["mon", "fri"],
      photos: [{ id: "ph1", url: "u", caption: null, position: 0 }],
      documents: [
        {
          id: "d1",
          kind: "contract",
          r2Key: "org1/listings/l1/documents/contract/k.pdf",
          fileName: "c.pdf",
          mimeType: "application/pdf",
          sizeBytes: 10,
          updated_at: new Date("2026-07-10T08:00:00.000Z"),
        },
      ],
      amenities: [{ key: "WiFi" }],
      pricing: {
        minPrice: 100,
        defaultPrice: 200,
        cleaningFee: 80,
        cityTax: 5,
        weekendUplift: 0,
        currency: "RON",
      },
      calendarBlocks: [
        {
          id: "cb1",
          startDate: new Date("2026-07-15"),
          endDate: new Date("2026-07-20"),
          reason: null,
        },
      ],
    });
    expect(detail.assigned_agent_name).toBe("Aria Agent");
    expect(detail).toMatchObject({
      description: "A bright studio",
      houseRules: "No smoking",
      defaultAvailability: "available",
      checkinInfo: "Lockbox at the door",
      checkinDays: ["mon", "fri"],
    });
    expect(detail.amenities).toEqual(["WiFi"]);
    expect(detail.photos).toHaveLength(1);
    expect(detail.documents).toEqual([
      {
        id: "d1",
        kind: "contract",
        key: "org1/listings/l1/documents/contract/k.pdf",
        fileName: "c.pdf",
        mimeType: "application/pdf",
        sizeBytes: 10,
        uploadedAt: "2026-07-10T08:00:00.000Z",
      },
    ]);
    expect(detail.pricing?.defaultPrice).toBe(200);
    expect(detail.calendarBlocks[0].startDate).toBe("2026-07-15T00:00:00.000Z");
  });

  it("list item adds trimmed agent and owner names to the flat shape", () => {
    const item = toListingListItem({
      ...base,
      assignedAgent: { firstName: "Aria", lastName: "" },
      property: { owner: { firstName: "Otto", lastName: "Owner" } },
    });
    expect(item).toEqual({
      ...toListingResponse({ ...base }),
      assigned_agent_name: "Aria",
      owner_name: "Otto Owner",
    });
  });

  it("toPersonName joins first and last name and trims empty parts", () => {
    expect(toPersonName({ firstName: "Aria", lastName: "Agent" })).toBe("Aria Agent");
    expect(toPersonName({ firstName: "", lastName: "Agent" })).toBe("Agent");
  });
});

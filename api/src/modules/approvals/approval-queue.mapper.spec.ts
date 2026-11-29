import { ListingStatus, OtaPlatform } from "@prisma/client";
import { toApprovalQueueItem } from "./approval-queue.mapper";
import { ApprovalQueueRow } from "./approvals.repository";

function row(overrides: Partial<ApprovalQueueRow> = {}): ApprovalQueueRow {
  return {
    id: "list_1",
    organization_id: "org_1",
    property_id: "prop_1",
    assigned_agent_id: "agent_1",
    title: "Cozy studio",
    description: "",
    status: ListingStatus.PENDING_APPROVAL,
    otaPlatforms: [OtaPlatform.Booking],
    returnReason: null,
    suspendReason: null,
    houseRules: "",
    defaultAvailability: null,
    checkinInfo: "",
    checkinDays: [],
    created_at: new Date("2026-07-01T10:00:00.000Z"),
    updated_at: new Date("2026-07-09T10:00:00.000Z"),
    assignedAgent: { firstName: "Aria", lastName: "Agent" },
    property: {
      id: "prop_1",
      name: "Apartament Central",
      city: "Bucharest",
      thumbnailUrl: "https://cdn.example/thumb.jpg",
    },
    ...overrides,
  };
}

describe("toApprovalQueueItem", () => {
  it("returns the snake_case listing shape plus agent_name and property", () => {
    expect(toApprovalQueueItem(row())).toEqual({
      id: "list_1",
      property_id: "prop_1",
      title: "Cozy studio",
      status: "PENDING_APPROVAL",
      assigned_agent_id: "agent_1",
      updated_at: "2026-07-09T10:00:00.000Z",
      ota_platforms: ["Booking"],
      agent_name: "Aria Agent",
      property: {
        id: "prop_1",
        name: "Apartament Central",
        city: "Bucharest",
        thumbnail_url: "https://cdn.example/thumb.jpg",
      },
    });
  });

  it("trims the agent name when a name part is empty", () => {
    const item = toApprovalQueueItem(row({ assignedAgent: { firstName: "Aria", lastName: "" } }));
    expect(item.agent_name).toBe("Aria");
  });

  it("carries return_reason when present", () => {
    const item = toApprovalQueueItem(row({ returnReason: "Fix the photos please" }));
    expect(item.return_reason).toBe("Fix the photos please");
  });
});

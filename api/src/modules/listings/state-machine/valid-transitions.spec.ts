import { ListingStatus } from "@prisma/client";
import { VALID_TRANSITIONS, isValidTransition, transitionRule } from "./valid-transitions";

const ALL: ListingStatus[] = [
  "DRAFT",
  "IN_PROGRESS",
  "READY_FOR_APPROVAL",
  "PENDING_APPROVAL",
  "APPROVED",
  "LIVE",
  "RETURNED_TO_AGENT",
  "SUSPENDED",
  "ARCHIVED",
];

describe("VALID_TRANSITIONS", () => {
  it("mirrors the api/CLAUDE.md §4 table exactly", () => {
    expect(VALID_TRANSITIONS).toEqual({
      DRAFT: ["IN_PROGRESS", "ARCHIVED"],
      IN_PROGRESS: ["READY_FOR_APPROVAL", "DRAFT", "ARCHIVED"],
      READY_FOR_APPROVAL: ["PENDING_APPROVAL", "IN_PROGRESS"],
      PENDING_APPROVAL: ["APPROVED", "RETURNED_TO_AGENT"],
      APPROVED: ["LIVE", "SUSPENDED", "RETURNED_TO_AGENT"],
      LIVE: ["SUSPENDED", "ARCHIVED"],
      RETURNED_TO_AGENT: ["IN_PROGRESS"],
      SUSPENDED: ["APPROVED", "ARCHIVED"],
      ARCHIVED: [],
    });
  });

  it("has an entry for every ListingStatus (total function)", () => {
    for (const s of ALL) {
      expect(VALID_TRANSITIONS[s]).toBeDefined();
    }
  });

  it("ARCHIVED is terminal", () => {
    expect(VALID_TRANSITIONS.ARCHIVED).toEqual([]);
    for (const s of ALL) {
      expect(isValidTransition("ARCHIVED", s)).toBe(false);
    }
  });

  it("isValidTransition accepts listed pairs and rejects unlisted pairs", () => {
    expect(isValidTransition("DRAFT", "IN_PROGRESS")).toBe(true);
    expect(isValidTransition("IN_PROGRESS", "READY_FOR_APPROVAL")).toBe(true);
    expect(isValidTransition("PENDING_APPROVAL", "APPROVED")).toBe(true);
    expect(isValidTransition("APPROVED", "LIVE")).toBe(true);
    // unlisted / illegal jumps
    expect(isValidTransition("DRAFT", "LIVE")).toBe(false);
    expect(isValidTransition("PENDING_APPROVAL", "LIVE")).toBe(false);
    expect(isValidTransition("LIVE", "APPROVED")).toBe(false);
    expect(isValidTransition("RETURNED_TO_AGENT", "PENDING_APPROVAL")).toBe(false);
  });

  it("every listed transition has a role rule", () => {
    for (const from of ALL) {
      for (const to of VALID_TRANSITIONS[from]) {
        expect(transitionRule(from, to)).toBeDefined();
      }
    }
  });

  it("assigns manager to approval transitions and org-admin to archival", () => {
    expect(transitionRule("PENDING_APPROVAL", "APPROVED")?.roles).toEqual(["PUBLISHING_MANAGER"]);
    expect(transitionRule("APPROVED", "LIVE")?.roles).toEqual(["PUBLISHING_MANAGER"]);
    expect(transitionRule("LIVE", "ARCHIVED")?.roles).toEqual(["ORG_ADMIN"]);
    expect(transitionRule("IN_PROGRESS", "READY_FOR_APPROVAL")?.roles).toEqual(["AGENT"]);
    expect(transitionRule("IN_PROGRESS", "READY_FOR_APPROVAL")?.requiresAssignedAgent).toBe(true);
  });
});

import { ORG_ADMIN_LOCKED_FIELDS } from "./organizations.locked-fields";

describe("ORG_ADMIN_LOCKED_FIELDS", () => {
  it("matches api/CLAUDE.md §6 verbatim (14 fields, in order)", () => {
    expect(ORG_ADMIN_LOCKED_FIELDS).toEqual([
      "plan",
      "maxUsers",
      "maxProperties",
      "maxListingsPerProperty",
      "status",
      "billingStatus",
      "billingEmail",
      "renewalDate",
      "cui",
      "legalForm",
      "registrationNumber",
      "subdomain",
      "internalNotes",
      "currentUserCount",
    ]);
  });
});

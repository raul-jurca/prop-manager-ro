import { ForbiddenException } from "@nestjs/common";
import { ListingStatus, Role } from "@prisma/client";
import { AGENT_LOCKED_STATUSES, assertCanEditListing } from "./listing-edit-policy";

const listing = (status: ListingStatus = ListingStatus.IN_PROGRESS) => ({
  status,
  assigned_agent_id: "agent_1",
});

describe("assertCanEditListing", () => {
  it.each([Role.SYSTEM_ADMINISTRATOR, Role.ORG_ADMIN])("lets %s edit any listing", (role) => {
    for (const status of Object.values(ListingStatus)) {
      expect(() => assertCanEditListing(listing(status), { sub: "x", role })).not.toThrow();
    }
  });

  it("lets the assigned agent edit an unlocked listing", () => {
    expect(() =>
      assertCanEditListing(listing(), { sub: "agent_1", role: Role.AGENT }),
    ).not.toThrow();
  });

  it("forbids an agent who is not assigned", () => {
    expect(() => assertCanEditListing(listing(), { sub: "agent_2", role: Role.AGENT })).toThrow(
      "You are not assigned to this listing.",
    );
  });

  it.each(AGENT_LOCKED_STATUSES)("forbids the assigned agent at locked status %s", (status) => {
    expect(() =>
      assertCanEditListing(listing(status), { sub: "agent_1", role: Role.AGENT }),
    ).toThrow("This listing is locked for editing at its current stage.");
  });

  it.each([Role.PUBLISHING_MANAGER, Role.OWNER, Role.DEVELOPER])("forbids %s", (role) => {
    expect(() => assertCanEditListing(listing(), { sub: "agent_1", role })).toThrow(
      ForbiddenException,
    );
  });
});

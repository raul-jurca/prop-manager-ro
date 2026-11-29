import { describe, expect, it } from "vitest";
import { reviewActions } from "@/lib/listing-review";
import type { ListingStatus } from "@/types/listing.types";

const none = { approve: false, return: false, suspend: false, publish: false };

describe("reviewActions", () => {
  it.each<[ListingStatus, ReturnType<typeof reviewActions>]>([
    ["PENDING_APPROVAL", { ...none, approve: true, return: true }],
    ["APPROVED", { ...none, return: true, suspend: true, publish: true }],
    ["LIVE", { ...none, suspend: true }],
    ["SUSPENDED", { ...none, approve: true }],
    ["READY_FOR_APPROVAL", none],
    ["DRAFT", none],
    ["IN_PROGRESS", none],
    ["RETURNED_TO_AGENT", none],
    ["ARCHIVED", none],
  ])("%s", (status, expected) => {
    expect(reviewActions(status)).toEqual(expected);
  });
});

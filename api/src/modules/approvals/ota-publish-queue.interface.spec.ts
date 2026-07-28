import { NoopOtaPublishQueue } from "./ota-publish-queue.interface";

describe("NoopOtaPublishQueue", () => {
  it("resolves without throwing", async () => {
    const queue = new NoopOtaPublishQueue();
    await expect(
      queue.enqueuePublish({ listingId: "listing_1", organizationId: "org_1" }),
    ).resolves.toBeUndefined();
  });
});

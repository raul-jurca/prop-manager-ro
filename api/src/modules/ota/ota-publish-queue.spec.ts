import { OtaPlatform } from "@prisma/client";
import { BullOtaPublishQueue } from "./ota-publish-queue";
import { OtaService } from "./ota.service";

describe("BullOtaPublishQueue", () => {
  function build() {
    const ota = {
      enqueuePublish: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<OtaService>;
    return { ota, queue: new BullOtaPublishQueue(ota) };
  }

  it("delegates to OtaService.enqueuePublish with the platforms", async () => {
    const { ota, queue } = build();

    await queue.enqueuePublish({
      listingId: "listing_1",
      organizationId: "org_1",
      platforms: [OtaPlatform.Booking, OtaPlatform.Airbnb],
    });

    expect(ota.enqueuePublish).toHaveBeenCalledTimes(1);
    expect(ota.enqueuePublish).toHaveBeenCalledWith({
      listingId: "listing_1",
      organizationId: "org_1",
      platforms: [OtaPlatform.Booking, OtaPlatform.Airbnb],
    });
  });

  it("does nothing when the listing has no platforms", async () => {
    const { ota, queue } = build();

    await queue.enqueuePublish({ listingId: "listing_1", organizationId: "org_1", platforms: [] });

    expect(ota.enqueuePublish).not.toHaveBeenCalled();
  });

  it("propagates an enqueue failure to the caller", async () => {
    const { ota, queue } = build();
    ota.enqueuePublish.mockRejectedValueOnce(new Error("Redis down"));

    await expect(
      queue.enqueuePublish({
        listingId: "listing_1",
        organizationId: "org_1",
        platforms: [OtaPlatform.Booking],
      }),
    ).rejects.toThrow("Redis down");
  });
});

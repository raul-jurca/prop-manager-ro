import { Job } from "bullmq";
import { OtaAdapterError, OtaListingSnapshot } from "./adapters/ota-channel-adapter";
import { OtaSyncJobData } from "./ota.types";
import { OTA_LAST_ERROR_MAX, OtaSyncProcessor } from "./ota-sync.processor";

describe("OtaSyncProcessor", () => {
  const repo = {
    setState: jest.fn(),
    findListingSnapshot: jest.fn(),
  };
  const adapter = { pushListing: jest.fn(), unpublishListing: jest.fn() };
  const registry = { get: jest.fn(() => adapter) };
  const realtime = { emitOtaSyncState: jest.fn() };
  const processor = new OtaSyncProcessor(repo as never, registry as never, realtime);

  const DATA: OtaSyncJobData = {
    otaSyncId: "ota-1",
    organizationId: "org-1",
    listingId: "list-1",
    platform: "Booking",
    trigger: "connect",
  };
  const SNAPSHOT: OtaListingSnapshot = {
    listingId: "list-1",
    organizationId: "org-1",
    title: "Vila",
    description: null,
    propertyName: "Vila Oana",
    city: "Cluj",
    basePrice: 280,
    currency: "RON",
    photoUrls: ["https://p/1.jpg"],
    amenities: ["WiFi"],
  };
  const job = () => {
    const discard = jest.fn();
    return { job: { data: DATA, discard } as unknown as Job<OtaSyncJobData>, discard };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    repo.setState.mockImplementation((id: string, _org: string, state: string) =>
      Promise.resolve({ id, state, externalId: null }),
    );
    repo.findListingSnapshot.mockResolvedValue(SNAPSHOT);
  });

  it("SYNCING → push with the snapshot → SYNCED with the externalId, emitting each step", async () => {
    adapter.pushListing.mockResolvedValue({ externalId: "sbx-booking-list-1" });

    await processor.process(job().job);

    expect(repo.setState).toHaveBeenNthCalledWith(1, "ota-1", "org-1", "SYNCING", undefined);
    expect(repo.findListingSnapshot).toHaveBeenCalledWith("list-1", "org-1");
    expect(registry.get).toHaveBeenCalledWith("Booking");
    expect(adapter.pushListing).toHaveBeenCalledWith({
      otaSyncId: "ota-1",
      trigger: "connect",
      externalId: null,
      listing: SNAPSHOT,
    });
    expect(repo.setState).toHaveBeenNthCalledWith(2, "ota-1", "org-1", "SYNCED", {
      lastSyncAt: expect.any(Date),
      lastError: null,
      externalId: "sbx-booking-list-1",
    });
    expect(realtime.emitOtaSyncState).toHaveBeenCalledTimes(2);
    expect(realtime.emitOtaSyncState).toHaveBeenNthCalledWith(
      1,
      "org-1",
      expect.objectContaining({ id: "ota-1", state: "SYNCING" }),
    );
    expect(realtime.emitOtaSyncState).toHaveBeenNthCalledWith(
      2,
      "org-1",
      expect.objectContaining({ id: "ota-1", state: "SYNCED" }),
    );
  });

  it("passes the stored externalId on a resync", async () => {
    repo.setState.mockResolvedValueOnce({ id: "ota-1", state: "SYNCING", externalId: "ext-9" });
    adapter.pushListing.mockResolvedValue({ externalId: "ext-9" });
    await processor.process(job().job);
    expect(adapter.pushListing).toHaveBeenCalledWith(
      expect.objectContaining({ externalId: "ext-9" }),
    );
  });

  it("a retryable error → FAILED + rethrow, the job is not discarded", async () => {
    const error = new OtaAdapterError("Sandbox: Booking rejected the listing", { retryable: true });
    adapter.pushListing.mockRejectedValue(error);
    const { job: j, discard } = job();

    await expect(processor.process(j)).rejects.toBe(error);

    expect(repo.setState).toHaveBeenLastCalledWith("ota-1", "org-1", "FAILED", {
      lastError: "Sandbox: Booking rejected the listing",
    });
    expect(realtime.emitOtaSyncState).toHaveBeenLastCalledWith(
      "org-1",
      expect.objectContaining({ id: "ota-1", state: "FAILED" }),
    );
    expect(discard).not.toHaveBeenCalled();
  });

  it("an unexpected error is treated as retryable", async () => {
    adapter.pushListing.mockRejectedValue(new Error("socket hang up"));
    const { job: j, discard } = job();
    await expect(processor.process(j)).rejects.toThrow("socket hang up");
    expect(discard).not.toHaveBeenCalled();
  });

  it("a non-retryable error → FAILED + discard + rethrow", async () => {
    adapter.pushListing.mockRejectedValue(
      new OtaAdapterError("Sandbox: listing has no title/photos", { retryable: false }),
    );
    const { job: j, discard } = job();

    await expect(processor.process(j)).rejects.toThrow("no title/photos");

    expect(repo.setState).toHaveBeenLastCalledWith("ota-1", "org-1", "FAILED", {
      lastError: "Sandbox: listing has no title/photos",
    });
    expect(discard).toHaveBeenCalledTimes(1);
  });

  it("a missing listing → FAILED 'Listing not found' and the job is discarded", async () => {
    repo.findListingSnapshot.mockResolvedValue(null);
    const { job: j, discard } = job();

    await expect(processor.process(j)).rejects.toThrow("Listing not found");

    expect(adapter.pushListing).not.toHaveBeenCalled();
    expect(repo.setState).toHaveBeenLastCalledWith("ota-1", "org-1", "FAILED", {
      lastError: "Listing not found",
    });
    expect(discard).toHaveBeenCalledTimes(1);
  });

  it("a channel deleted meanwhile → no snapshot, no push and no further write", async () => {
    repo.setState.mockResolvedValueOnce(null);

    await expect(processor.process(job().job)).resolves.toBeUndefined();

    expect(repo.findListingSnapshot).not.toHaveBeenCalled();
    expect(adapter.pushListing).not.toHaveBeenCalled();
    expect(repo.setState).toHaveBeenCalledTimes(1);
    expect(repo.setState).toHaveBeenCalledWith("ota-1", "org-1", "SYNCING", undefined);
  });

  it("truncates a long error message to OTA_LAST_ERROR_MAX characters", async () => {
    adapter.pushListing.mockRejectedValue(new Error("x".repeat(OTA_LAST_ERROR_MAX + 100)));
    await expect(processor.process(job().job)).rejects.toThrow();
    expect(repo.setState).toHaveBeenLastCalledWith("ota-1", "org-1", "FAILED", {
      lastError: "x".repeat(OTA_LAST_ERROR_MAX),
    });
  });

  it("does not emit when the row is gone (setState returns null)", async () => {
    repo.setState.mockResolvedValue(null);
    await processor.process(job().job);
    expect(realtime.emitOtaSyncState).not.toHaveBeenCalled();
  });

  it("unpublishes its own push when the channel was disconnected while it ran", async () => {
    adapter.pushListing.mockResolvedValue({ externalId: "ext-1" });
    adapter.unpublishListing.mockRejectedValueOnce(new Error("channel down"));
    repo.setState
      .mockResolvedValueOnce({ id: "ota-1", state: "SYNCING", externalId: null })
      .mockResolvedValueOnce(null); // SYNCED write: row deleted meanwhile

    await expect(processor.process(job().job)).resolves.toBeUndefined();

    expect(adapter.unpublishListing).toHaveBeenCalledWith({
      externalId: "ext-1",
      organizationId: "org-1",
    });
    expect(realtime.emitOtaSyncState).toHaveBeenCalledTimes(1);
  });

  it("does not unpublish after a normal SYNCED write", async () => {
    adapter.pushListing.mockResolvedValue({ externalId: "ext-1" });
    await processor.process(job().job);
    expect(adapter.unpublishListing).not.toHaveBeenCalled();
  });

  it("still discards and rethrows the original error when the FAILED write throws", async () => {
    const error = new OtaAdapterError("Sandbox: listing has no title/photos", { retryable: false });
    adapter.pushListing.mockRejectedValue(error);
    repo.setState
      .mockResolvedValueOnce({ id: "ota-1", state: "SYNCING", externalId: null })
      .mockRejectedValueOnce(new Error("db timeout"));
    const { job: j, discard } = job();

    await expect(processor.process(j)).rejects.toBe(error);
    expect(discard).toHaveBeenCalledTimes(1);
  });
});

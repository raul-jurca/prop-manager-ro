import { Job } from "bullmq";
import { OtaSyncJobData } from "./ota.types";
import { OtaSyncProcessor } from "./ota-sync.processor";

describe("OtaSyncProcessor", () => {
  const repo = { setState: jest.fn() };
  const realtime = { emitOtaSyncState: jest.fn() };
  const processor = new OtaSyncProcessor(repo as never, realtime as never);

  const DATA: OtaSyncJobData = {
    otaSyncId: "ota-1",
    organizationId: "org-1",
    listingId: "list-1",
    platform: "Booking",
    trigger: "connect",
  };
  const job = (data: OtaSyncJobData): Job<OtaSyncJobData> => ({ data }) as Job<OtaSyncJobData>;

  beforeEach(() => jest.clearAllMocks());

  it("transitions SYNCING → SYNCED and emits ota:sync-state at each step", async () => {
    repo.setState
      .mockResolvedValueOnce({ id: "ota-1", state: "SYNCING" })
      .mockResolvedValueOnce({ id: "ota-1", state: "SYNCED" });

    await processor.process(job(DATA));

    expect(repo.setState).toHaveBeenNthCalledWith(1, "ota-1", "org-1", "SYNCING");
    expect(repo.setState).toHaveBeenNthCalledWith(
      2,
      "ota-1",
      "org-1",
      "SYNCED",
      expect.objectContaining({ lastError: null }),
    );
    expect(realtime.emitOtaSyncState).toHaveBeenCalledTimes(2);
    expect(realtime.emitOtaSyncState).toHaveBeenNthCalledWith(1, "org-1", {
      id: "ota-1",
      state: "SYNCING",
    });
    expect(realtime.emitOtaSyncState).toHaveBeenNthCalledWith(2, "org-1", {
      id: "ota-1",
      state: "SYNCED",
    });
  });

  it("marks the channel FAILED and rethrows when the sync step throws", async () => {
    repo.setState
      .mockResolvedValueOnce({ id: "ota-1", state: "SYNCING" }) // SYNCING write
      .mockRejectedValueOnce(new Error("channel down")) // SYNCED write throws
      .mockResolvedValueOnce({ id: "ota-1", state: "FAILED" }); // FAILED write

    await expect(processor.process(job(DATA))).rejects.toThrow("channel down");

    expect(repo.setState).toHaveBeenNthCalledWith(3, "ota-1", "org-1", "FAILED", {
      lastError: "channel down",
    });
    expect(realtime.emitOtaSyncState).toHaveBeenLastCalledWith("org-1", {
      id: "ota-1",
      state: "FAILED",
    });
  });
});

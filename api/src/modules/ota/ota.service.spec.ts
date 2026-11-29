import { NotFoundException } from "@nestjs/common";
import { OtaService } from "./ota.service";

describe("OtaService", () => {
  const repo = {
    findListing: jest.fn(),
    upsertPending: jest.fn(),
    findChannel: jest.fn(),
    deleteChannel: jest.fn(),
    listForOrg: jest.fn(),
    setState: jest.fn(),
  };
  const queue = { add: jest.fn() };
  const service = new OtaService(repo as never, queue as never);

  const CHANNEL = {
    id: "ota-1",
    organization_id: "org-1",
    listing_id: "list-1",
    platform: "Booking",
    state: "PENDING",
  };

  beforeEach(() => jest.clearAllMocks());

  describe("connect", () => {
    it("upserts a PENDING channel and queues an ota-sync job", async () => {
      repo.findListing.mockResolvedValue({ id: "list-1" });
      repo.upsertPending.mockResolvedValue(CHANNEL);

      const result = await service.connect("org-1", "list-1", {
        platform: "Booking",
        credentials: { apiKey: "x" },
      } as never);

      expect(repo.upsertPending).toHaveBeenCalledWith("list-1", "Booking", "org-1");
      expect(queue.add).toHaveBeenCalledWith(
        "sync",
        expect.objectContaining({
          otaSyncId: "ota-1",
          organizationId: "org-1",
          listingId: "list-1",
          platform: "Booking",
          trigger: "connect",
        }),
        expect.any(Object),
      );
      expect(result).toBe(CHANNEL);
    });

    it("404s when the listing is not in the tenant and does not queue", async () => {
      repo.findListing.mockResolvedValue(null);
      await expect(
        service.connect("org-1", "nope", { platform: "Booking", credentials: {} } as never),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(queue.add).not.toHaveBeenCalled();
    });

    it("never places credentials in the job payload", async () => {
      repo.findListing.mockResolvedValue({ id: "list-1" });
      repo.upsertPending.mockResolvedValue(CHANNEL);
      await service.connect("org-1", "list-1", {
        platform: "Booking",
        credentials: { secret: "top-secret-token" },
      } as never);
      const payload = queue.add.mock.calls[0][1];
      expect(JSON.stringify(payload)).not.toContain("top-secret-token");
      expect(payload).not.toHaveProperty("credentials");
    });
  });

  describe("resync", () => {
    it("404s when the channel is not connected", async () => {
      repo.findChannel.mockResolvedValue(null);
      await expect(service.resync("org-1", "list-1", "Booking")).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(queue.add).not.toHaveBeenCalled();
    });

    it("re-queues an existing channel with trigger=resync", async () => {
      repo.findChannel.mockResolvedValue(CHANNEL);
      repo.upsertPending.mockResolvedValue(CHANNEL);
      await service.resync("org-1", "list-1", "Booking");
      expect(queue.add).toHaveBeenCalledWith(
        "sync",
        expect.objectContaining({ trigger: "resync" }),
        expect.any(Object),
      );
    });
  });

  describe("disconnect", () => {
    it("404s when nothing was deleted", async () => {
      repo.deleteChannel.mockResolvedValue(0);
      await expect(service.disconnect("list-1", "Booking")).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it("resolves when a channel was deleted", async () => {
      repo.deleteChannel.mockResolvedValue(1);
      await expect(service.disconnect("list-1", "Booking")).resolves.toBeUndefined();
    });
  });

  describe("enqueuePublish", () => {
    it("upserts + queues one publish job per platform", async () => {
      repo.upsertPending.mockResolvedValue(CHANNEL);
      await service.enqueuePublish({
        organizationId: "org-1",
        listingId: "list-1",
        platforms: ["Booking", "Airbnb"] as never,
      });
      expect(repo.upsertPending).toHaveBeenCalledTimes(2);
      expect(repo.upsertPending).toHaveBeenCalledWith("list-1", "Airbnb", "org-1");
      expect(queue.add).toHaveBeenCalledTimes(2);
      expect(queue.add.mock.calls[0][1]).toEqual(expect.objectContaining({ trigger: "publish" }));
      expect(repo.setState).not.toHaveBeenCalled();
    });

    it("writes every channel row before queuing, marks a failed one FAILED and rejects", async () => {
      repo.upsertPending
        .mockResolvedValueOnce({ ...CHANNEL, id: "ota-1", platform: "Booking" })
        .mockResolvedValueOnce({ ...CHANNEL, id: "ota-2", platform: "Airbnb" });
      queue.add.mockRejectedValueOnce(new Error("Redis down")).mockResolvedValueOnce({});

      await expect(
        service.enqueuePublish({
          organizationId: "org-1",
          listingId: "list-1",
          platforms: ["Booking", "Airbnb"] as never,
        }),
      ).rejects.toThrow("Booking: Redis down");

      expect(repo.upsertPending).toHaveBeenCalledTimes(2);
      expect(repo.upsertPending.mock.invocationCallOrder[1]).toBeLessThan(
        queue.add.mock.invocationCallOrder[0],
      );
      expect(repo.setState).toHaveBeenCalledTimes(1);
      expect(repo.setState).toHaveBeenCalledWith("ota-1", "org-1", "FAILED", {
        lastError: "Could not queue the OTA push: Redis down",
      });
    });

    it("gives up on a queue.add that never settles (Redis unreachable)", async () => {
      jest.useFakeTimers();
      try {
        repo.upsertPending.mockResolvedValue(CHANNEL);
        queue.add.mockReturnValueOnce(new Promise(() => undefined));

        const pending = service.enqueuePublish({
          organizationId: "org-1",
          listingId: "list-1",
          platforms: ["Booking"] as never,
        });
        const assertion = expect(pending).rejects.toThrow("timed out");
        await jest.advanceTimersByTimeAsync(5000);
        await assertion;

        expect(repo.setState).toHaveBeenCalledWith(
          "ota-1",
          "org-1",
          "FAILED",
          expect.objectContaining({ lastError: expect.stringContaining("timed out") }),
        );
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe("getChannels", () => {
    it("groups OtaSync rows by listing and strips the joined listing", async () => {
      repo.listForOrg.mockResolvedValue([
        {
          ...CHANNEL,
          id: "o1",
          platform: "Booking",
          listing: { id: "list-1", title: "Vila Oana" },
        },
        { ...CHANNEL, id: "o2", platform: "Airbnb", listing: { id: "list-1", title: "Vila Oana" } },
      ]);
      const groups = await service.getChannels();
      expect(groups).toHaveLength(1);
      expect(groups[0]).toMatchObject({ listingId: "list-1", title: "Vila Oana" });
      expect(groups[0].channels).toHaveLength(2);
      expect(groups[0].channels[0]).not.toHaveProperty("listing");
    });
  });
});

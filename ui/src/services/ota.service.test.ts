import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { otaService } = await import("@/services/ota.service");

const BASE = "http://localhost:7003/api";

describe("otaService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("getChannels unwraps { data }", async () => {
    const groups = [{ listingId: "l1", title: "Vila", channels: [] }];
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { data: groups }));

    await expect(otaService.getChannels()).resolves.toEqual(groups);
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/ota/channels`,
      method: "GET",
      body: undefined,
    });
  });

  it("connect POSTs platform + credentials and unwraps { data }", async () => {
    const channel = { id: "s1", platform: "Booking", state: "PENDING" };
    fetchMock.mockResolvedValueOnce(jsonResponse(201, { data: channel }));

    await expect(otaService.connect("l1", "Booking", { apiKey: "k" })).resolves.toEqual(channel);
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/ota/listings/l1/connect`,
      method: "POST",
      body: { platform: "Booking", credentials: { apiKey: "k" } },
    });
  });

  it("resync POSTs the platform and unwraps { data }", async () => {
    const channel = { id: "s1", platform: "Airbnb", state: "PENDING" };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { data: channel }));

    await expect(otaService.resync("l1", "Airbnb")).resolves.toEqual(channel);
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/ota/listings/l1/resync`,
      method: "POST",
      body: { platform: "Airbnb" },
    });
  });

  it("disconnect DELETEs /ota/listings/:id/:platform", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(otaService.disconnect("l1", "VRBO")).resolves.toBeUndefined();
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/ota/listings/l1/VRBO`,
      method: "DELETE",
      body: undefined,
    });
  });

  it("getAdapterInfo GETs /ota/adapter and unwraps { data }", async () => {
    const info = { mode: "sandbox", webhooksEnabled: true, platforms: ["Booking", "Airbnb"] };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { data: info }));

    await expect(otaService.getAdapterInfo()).resolves.toEqual(info);
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/ota/adapter`,
      method: "GET",
      body: undefined,
    });
  });
});

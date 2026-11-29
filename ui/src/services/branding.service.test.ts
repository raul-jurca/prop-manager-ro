import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";
import { DEFAULT_BRANDING } from "@/lib/tenant-branding";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { brandingService } = await import("@/services/branding.service");

const BASE = "http://localhost:7003/api";

describe("brandingService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(200, {})));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("update PATCHes /branding/:orgId without organizationId", async () => {
    await brandingService.update("o1", {
      ...DEFAULT_BRANDING,
      organizationId: "o1",
      tagline: "Hi",
    });

    const call = fetchCall(fetchMock);
    expect(call.url).toBe(`${BASE}/branding/o1`);
    expect(call.method).toBe("PATCH");
    expect(call.body).not.toHaveProperty("organizationId");
    expect(call.body).toMatchObject({ tagline: "Hi", slug: DEFAULT_BRANDING.slug });
  });

  it("getBySlug GETs the public by-slug path", async () => {
    await brandingService.getBySlug("demo");

    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/branding/by-slug/demo`,
      method: "GET",
      body: undefined,
    });
  });
});

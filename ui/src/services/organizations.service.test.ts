import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";
import { getSystemOrganizations } from "@/data/mock-system-organizations";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { organizationsService } = await import("@/services/organizations.service");

const BASE = "http://localhost:7003/api";
const org = getSystemOrganizations()[0];

describe("organizationsService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(200, org)));
    vi.stubGlobal("fetch", fetchMock);
  });

  function sentBody(): Record<string, unknown> {
    return fetchCall(fetchMock).body as Record<string, unknown>;
  }

  it("save(new) POSTs /organizations with the stripped payload", async () => {
    await organizationsService.save(org, true);

    const call = fetchCall(fetchMock);
    expect(call.url).toBe(`${BASE}/organizations`);
    expect(call.method).toBe("POST");
    expect(sentBody()).not.toHaveProperty("id");
    expect(sentBody()).not.toHaveProperty("currentUserCount");
    expect(sentBody().branding).not.toHaveProperty("organizationId");
  });

  it("save(existing) PUTs /organizations/:id with the stripped payload", async () => {
    await organizationsService.save(org, false);

    const call = fetchCall(fetchMock);
    expect(call.url).toBe(`${BASE}/organizations/${org.id}`);
    expect(call.method).toBe("PUT");
    for (const key of ["id", "createdAt", "totalUsers", "totalOwners", "superUser"]) {
      expect(sentBody()).not.toHaveProperty(key);
    }
    expect(sentBody()).toMatchObject({ name: org.name, maxUsers: org.maxUsers });
  });

  it("getLimitsSource GETs /organizations/:id", async () => {
    await organizationsService.getLimitsSource("o1");

    expect(fetchCall(fetchMock)).toMatchObject({ url: `${BASE}/organizations/o1`, method: "GET" });
  });
});

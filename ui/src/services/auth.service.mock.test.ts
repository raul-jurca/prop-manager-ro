import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubLocalStorage } from "@/test/memory-storage";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));

const { authService } = await import("@/services/auth.service");
const { getUserByRole } = await import("@/data/mockData");

describe("authService (mock mode)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("me() returns the demo-role user and their organization without calling the API", async () => {
    stubLocalStorage({ "demo-role": "AGENT" });

    const me = await authService.me();

    const agent = getUserByRole("AGENT");
    expect(me.user).toEqual(agent);
    expect(me.user.role).toBe("AGENT");
    expect(me.organization?.id).toBe(agent.organization_id);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("me() defaults to the OWNER demo user when no role is stored", async () => {
    stubLocalStorage();

    const me = await authService.me();

    expect(me.user.role).toBe("OWNER");
  });
});

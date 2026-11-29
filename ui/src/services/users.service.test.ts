import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";
import { userLimitError } from "@/lib/api-errors";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { usersService } = await import("@/services/users.service");

const BASE = "http://localhost:7003/api";

describe("usersService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(200, {})));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("update PATCHes /users/:id with the profile fields", async () => {
    await usersService.update("u1", { name: "Ana Pop", phone: null, mfaMethod: "phone" });

    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/users/u1`,
      method: "PATCH",
      body: { name: "Ana Pop", phone: null, mfaMethod: "phone" },
    });
  });

  it("remove DELETEs /users/:id", async () => {
    await usersService.remove("u1");

    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/users/u1`,
      method: "DELETE",
      body: undefined,
    });
  });

  it.each([
    ["restore", () => usersService.restore("u1"), "restore"],
    ["resendInvite", () => usersService.resendInvite("u1"), "resend-invite"],
  ])("%s POSTs /users/:id/%s", async (_name, call, action) => {
    await call();

    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/users/u1/${action}`,
      method: "POST",
      body: {},
    });
  });

  it("a 403 USER_LIMIT_REACHED body is exposed through userLimitError", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(403, {
        statusCode: 403,
        code: "USER_LIMIT_REACHED",
        message: "User limit reached",
        maxUsers: 100,
        currentCount: 100,
      }),
    );

    const err: unknown = await usersService.restore("u1").catch((e: unknown) => e);
    expect(userLimitError(err)).toEqual({ maxUsers: 100, currentCount: 100 });
  });
});

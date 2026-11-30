import { afterEach, describe, expect, it, vi } from "vitest";

describe("userAvatarUrl", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@/lib/use-mocks");
  });

  async function load(useMocks: boolean) {
    vi.doMock("@/lib/use-mocks", () => ({ USE_MOCKS: useMocks }));
    const { userAvatarUrl } = await import("@/lib/user-avatar");
    const { setMockAvatar } = await import("@/data/mock-files");
    return { userAvatarUrl, setMockAvatar };
  }

  it("real mode: the user's avatarUrl, else null", async () => {
    const { userAvatarUrl, setMockAvatar } = await load(false);
    setMockAvatar("u1", "blob:ignored");
    expect(userAvatarUrl({ id: "u1", avatarUrl: "https://cdn/a.jpg" })).toBe("https://cdn/a.jpg");
    expect(userAvatarUrl({ id: "u1", avatarUrl: null })).toBeNull();
    expect(userAvatarUrl({ id: "u1" })).toBeNull();
  });

  it("demo mode: an avatar uploaded in this tab wins over the seeded one", async () => {
    const { userAvatarUrl, setMockAvatar } = await load(true);
    expect(userAvatarUrl({ id: "u1", avatarUrl: "https://seed/a.jpg" })).toBe("https://seed/a.jpg");
    expect(userAvatarUrl({ id: "u2" })).toBeNull();
    setMockAvatar("u1", "blob:new");
    expect(userAvatarUrl({ id: "u1", avatarUrl: "https://seed/a.jpg" })).toBe("blob:new");
  });
});

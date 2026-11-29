import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { filesService } = await import("@/services/files.service");
const { mockAvatarFor, mockFiles, resetMockFiles, subscribeMockAvatars } =
  await import("@/data/mock-files");

const { brandingService } = await import("@/services/branding.service");

const jpeg = () => new File([new Uint8Array(4)], "room.jpg", { type: "image/jpeg" });

describe("filesService (mock mode)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let created = 0;

  beforeEach(() => {
    created = 0;
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:mock-${++created}`);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  });

  afterEach(() => {
    resetMockFiles();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("upload stores an object URL under a mock key, with no network", async () => {
    const result = await filesService.upload({ kind: "photo", listingId: "list-1", file: jpeg() });

    expect(result).toEqual({ key: expect.stringMatching(/^mock\/photo\//), url: "blob:mock-1" });
    expect(mockFiles.get(result.key)).toEqual({
      url: "blob:mock-1",
      fileName: "room.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 4,
    });
  });

  it("upload validates like real mode", async () => {
    const gif = new File([new Uint8Array(4)], "a.gif", { type: "image/gif" });
    await expect(
      filesService.upload({ kind: "photo", listingId: "list-1", file: gif }),
    ).rejects.toMatchObject({ name: "UploadRejectedError", reason: "type" });
    expect(mockFiles.size).toBe(0);
  });

  it("an avatar upload is remembered per user", async () => {
    expect(mockAvatarFor("user-owner")).toBeNull();
    const { url } = await filesService.upload({
      kind: "avatar",
      userId: "user-owner",
      file: jpeg(),
    });
    expect(mockAvatarFor("user-owner")).toBe(url);
  });

  it("an avatar upload and a reset notify the avatar subscribers (demo views re-render)", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeMockAvatars(listener);
    await filesService.upload({ kind: "avatar", userId: "u1", file: jpeg() });
    expect(listener).toHaveBeenCalledTimes(1);
    await filesService.upload({ kind: "photo", listingId: "list-1", file: jpeg() });
    expect(listener).toHaveBeenCalledTimes(1);
    resetMockFiles();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    await filesService.upload({ kind: "avatar", userId: "u1", file: jpeg() });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("presignDownload returns the stored URL, else the sample PDF", async () => {
    const pdf = new File([new Uint8Array(4)], "iban.pdf", { type: "application/pdf" });
    const { key, url } = await filesService.upload({
      kind: "document",
      listingId: "list-1",
      documentKind: "iban",
      file: pdf,
    });

    await expect(filesService.presignDownload(key)).resolves.toMatchObject({ url });
    const sample = await filesService.presignDownload("demo-seeded");
    expect(sample.url).toBe("blob:mock-2");
    // The sample's object URL is created once.
    expect((await filesService.presignDownload("other")).url).toBe("blob:mock-2");
  });

  it("falls back to data: URLs where URL.createObjectURL does not exist", async () => {
    vi.spyOn(URL, "createObjectURL").mockRestore();
    const original = URL.createObjectURL;
    // Simulate a runtime without object URLs.
    Reflect.deleteProperty(URL, "createObjectURL");
    try {
      const { url } = await filesService.upload({ kind: "photo", listingId: "l", file: jpeg() });
      expect(url).toBe("data:image/jpeg,");
      expect((await filesService.presignDownload("x")).url).toMatch(/^data:application\/pdf,/);
    } finally {
      URL.createObjectURL = original;
    }
  });

  it("a document replace reuses its listing + kind key; a new avatar releases the old one", async () => {
    const pdf = () => new File([new Uint8Array(4)], "iban.pdf", { type: "application/pdf" });
    const target = {
      kind: "document" as const,
      listingId: "list-1",
      documentKind: "iban" as const,
    };
    const first = await filesService.upload({ ...target, file: pdf() });
    const second = await filesService.upload({ ...target, file: pdf() });
    expect(second.key).toBe(first.key);
    expect(mockFiles.size).toBe(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(first.url);

    const a1 = await filesService.upload({ kind: "avatar", userId: "u1", file: jpeg() });
    await filesService.upload({ kind: "avatar", userId: "u1", file: jpeg() });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(a1.url);
  });

  it("a branding upload is committed to the org branding at once and releases the image it replaces", async () => {
    const svg = () => new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" });
    const first = await filesService.upload({ kind: "logo", organizationId: "org-1", file: svg() });
    await expect(brandingService.getByOrgId("org-1")).resolves.toMatchObject({
      logoUrl: first.url,
    });
    const second = await filesService.upload({
      kind: "logo",
      organizationId: "org-1",
      file: svg(),
    });
    expect((await brandingService.getByOrgId("org-1")).logoUrl).toBe(second.url);
    expect(mockFiles.has(first.key)).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(first.url);

    const login = await filesService.upload({
      kind: "login-image",
      organizationId: "org-1",
      file: jpeg(),
    });
    expect(await brandingService.getByOrgId("org-1")).toMatchObject({
      logoUrl: second.url,
      loginImageUrl: login.url,
    });
  });

  it("deleteListingPhoto resolves", async () => {
    await expect(filesService.deleteListingPhoto("list-1", "p1")).resolves.toBeUndefined();
  });

  it("resetMockFiles clears the store and revokes the object URLs", async () => {
    await filesService.upload({ kind: "avatar", userId: "u1", file: jpeg() });
    resetMockFiles();
    expect(mockFiles.size).toBe(0);
    expect(mockAvatarFor("u1")).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-1");
  });
});

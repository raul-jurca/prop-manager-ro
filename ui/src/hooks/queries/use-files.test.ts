import { describe, expect, it, vi } from "vitest";
import { isBatchFatalUploadError, uploadSequentially } from "@/hooks/queries/use-files";
import { ApiError } from "@/lib/api-client";
import { UploadRejectedError } from "@/lib/upload-rules";

const file = (name: string) => new File([new Uint8Array(1)], name, { type: "image/jpeg" });

describe("uploadSequentially", () => {
  it("uploads one file at a time, in order, and reports each", async () => {
    const order: string[] = [];
    let inFlight = 0;
    const uploadOne = vi.fn(async (f: File) => {
      inFlight++;
      expect(inFlight).toBe(1);
      order.push(f.name);
      await Promise.resolve();
      inFlight--;
      return { key: f.name, url: `https://cdn/${f.name}` };
    });

    const outcomes = await uploadSequentially([file("a"), file("b"), file("c")], uploadOne);

    expect(order).toEqual(["a", "b", "c"]);
    expect(outcomes.map((o) => o.status)).toEqual(["uploaded", "uploaded", "uploaded"]);
    expect(outcomes[1]).toMatchObject({ result: { url: "https://cdn/b" } });
  });

  it("keeps going after a per-file failure", async () => {
    const rejected = new UploadRejectedError("photo", "size");
    const outcomes = await uploadSequentially([file("a"), file("b")], async (f) => {
      if (f.name === "a") throw rejected;
      return { key: "b", url: "u" };
    });
    expect(outcomes).toEqual([
      { file: expect.any(File), status: "failed", error: rejected },
      { file: expect.any(File), status: "uploaded", result: { key: "b", url: "u" } },
    ]);
  });

  it("skips the rest after a batch-fatal error", async () => {
    const storageOff = new ApiError(503, "off", { code: "STORAGE_NOT_CONFIGURED" });
    const uploadOne = vi.fn().mockRejectedValue(storageOff);
    const outcomes = await uploadSequentially([file("a"), file("b"), file("c")], uploadOne);
    expect(uploadOne).toHaveBeenCalledTimes(1);
    expect(outcomes.map((o) => o.status)).toEqual(["failed", "skipped", "skipped"]);
  });

  it("isBatchFatalUploadError: storage off, 401, 403, 404 — not per-file errors", () => {
    expect(isBatchFatalUploadError(new ApiError(503, "", { code: "STORAGE_NOT_CONFIGURED" }))).toBe(
      true,
    );
    expect(isBatchFatalUploadError(new ApiError(403, "Forbidden"))).toBe(true);
    expect(isBatchFatalUploadError(new ApiError(404, "Listing not found"))).toBe(true);
    expect(isBatchFatalUploadError(new ApiError(401, "Unauthenticated"))).toBe(true);
    expect(isBatchFatalUploadError(new ApiError(0, "", { code: "UPLOAD_FAILED" }))).toBe(false);
    // A storage 403 (expired signature) on one PUT is not an API permission error.
    expect(isBatchFatalUploadError(new ApiError(403, "", { code: "UPLOAD_FAILED" }))).toBe(false);
    expect(isBatchFatalUploadError(new UploadRejectedError("photo", "limit"))).toBe(true);
    expect(isBatchFatalUploadError(new ApiError(400, "", { code: "VALIDATION_ERROR" }))).toBe(
      false,
    );
    expect(isBatchFatalUploadError(new UploadRejectedError("photo", "type"))).toBe(false);
  });
});

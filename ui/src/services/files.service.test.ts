import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { UploadRejectedError } from "@/lib/upload-rules";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { filesService } = await import("@/services/files.service");

const BASE = "http://localhost:7003/api";
const PUT_URL = "http://localhost:7004/pms-assets/org1/listings/l1/photos/u1.jpg?X-Amz-Signature=s";

const presigned = (key = "org1/listings/l1/photos/u1.jpg") => ({
  key,
  url: PUT_URL,
  method: "PUT",
  headers: { "Content-Type": "image/jpeg" },
  expiresAt: "2026-11-30T10:05:00.000Z",
});

const jpeg = (size = 3) => new File([new Uint8Array(size)], "room.jpg", { type: "image/jpeg" });

describe("filesService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  /** presign → 200, PUT → 200, commit → 201 (overridable per call). */
  function stubHappyPath(commitBody: unknown = { key: "k", url: "https://cdn/k" }) {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, presigned()))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(jsonResponse(201, commitBody));
  }

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("upload: presign → plain PUT to the presigned URL → commit, in that order", async () => {
    stubHappyPath({ key: "org1/listings/l1/photos/u1.jpg", url: "https://cdn/u1.jpg" });
    const file = jpeg();

    await expect(filesService.upload({ kind: "photo", listingId: "l1", file })).resolves.toEqual({
      key: "org1/listings/l1/photos/u1.jpg",
      url: "https://cdn/u1.jpg",
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchCall(fetchMock, 0)).toEqual({
      url: `${BASE}/files/presign-upload`,
      method: "POST",
      body: {
        kind: "photo",
        mimeType: "image/jpeg",
        sizeBytes: 3,
        fileName: "room.jpg",
        listingId: "l1",
      },
    });

    // The storage PUT: exactly the signed headers, the File as body, no auth / cookies / base URL.
    const [putUrl, putInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(putUrl).toBe(PUT_URL);
    expect(putInit.method).toBe("PUT");
    expect(putInit.headers).toEqual({ "Content-Type": "image/jpeg" });
    expect(putInit.body).toBe(file);
    expect(putInit.credentials).toBeUndefined();
    expect(JSON.stringify(putInit.headers)).not.toContain("Authorization");

    expect(fetchCall(fetchMock, 2)).toEqual({
      url: `${BASE}/files/commit`,
      method: "POST",
      body: { key: "org1/listings/l1/photos/u1.jpg", entity: "listing-photo", entityId: "l1" },
    });
  });

  it("upload: document presign carries documentKind, commit meta { kind, fileName }", async () => {
    stubHappyPath();
    const file = new File([new Uint8Array(5)], "contract.pdf", { type: "application/pdf" });

    await filesService.upload({
      kind: "document",
      listingId: "l1",
      documentKind: "poze_pro",
      file,
    });

    expect(fetchCall(fetchMock, 0).body).toEqual({
      kind: "document",
      mimeType: "application/pdf",
      sizeBytes: 5,
      fileName: "contract.pdf",
      listingId: "l1",
      documentKind: "poze_pro",
    });
    expect(fetchCall(fetchMock, 2).body).toEqual({
      key: "org1/listings/l1/photos/u1.jpg",
      entity: "listing-document",
      entityId: "l1",
      meta: { kind: "poze_pro", fileName: "contract.pdf" },
    });
  });

  it("upload: branding sends ?organizationId= on presign and commit, entity per kind", async () => {
    const png = new File([new Uint8Array(2)], "logo.png", { type: "image/png" });
    stubHappyPath();
    await filesService.upload({ kind: "logo", organizationId: "org 2", file: png });
    expect(fetchCall(fetchMock, 0).url).toBe(`${BASE}/files/presign-upload?organizationId=org%202`);
    expect(fetchCall(fetchMock, 0).body).toEqual({
      kind: "logo",
      mimeType: "image/png",
      sizeBytes: 2,
      fileName: "logo.png",
    });
    expect(fetchCall(fetchMock, 2)).toMatchObject({
      url: `${BASE}/files/commit?organizationId=org%202`,
      body: { entity: "branding-logo", entityId: "org 2" },
    });

    stubHappyPath();
    await filesService.upload({ kind: "login-image", organizationId: "org2", file: png });
    expect(fetchCall(fetchMock, 5).body).toMatchObject({
      entity: "branding-login-image",
      entityId: "org2",
    });
  });

  it("upload: avatar presign names the user (entityId), no organization query", async () => {
    stubHappyPath();
    await filesService.upload({ kind: "avatar", userId: "u1", file: jpeg() });
    expect(fetchCall(fetchMock, 0)).toMatchObject({
      url: `${BASE}/files/presign-upload`,
      body: { kind: "avatar", entityId: "u1" },
    });
    expect(fetchCall(fetchMock, 2).body).toEqual({
      key: "org1/listings/l1/photos/u1.jpg",
      entity: "avatar",
      entityId: "u1",
    });
  });

  it("upload: client validation rejects before any request", async () => {
    const gif = new File([new Uint8Array(3)], "a.gif", { type: "image/gif" });
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "a.png", { type: "image/png" });
    const empty = new File([], "a.jpg", { type: "image/jpeg" });

    await expect(
      filesService.upload({ kind: "photo", listingId: "l1", file: gif }),
    ).rejects.toMatchObject({ name: "UploadRejectedError", kind: "photo", reason: "type" });
    await expect(
      filesService.upload({ kind: "avatar", userId: "u1", file: big }),
    ).rejects.toMatchObject({ kind: "avatar", reason: "size" });
    await expect(
      filesService.upload({ kind: "photo", listingId: "l1", file: empty }),
    ).rejects.toMatchObject({ reason: "empty" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("upload: a non-2xx PUT → UPLOAD_FAILED and no commit", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, presigned()))
      .mockResolvedValueOnce(new Response("denied", { status: 403 }));

    const error = await filesService
      .upload({ kind: "photo", listingId: "l1", file: jpeg() })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: "UPLOAD_FAILED" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("upload: a network / CORS failure on the PUT → UPLOAD_FAILED (status 0)", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, presigned()))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(
      filesService.upload({ kind: "photo", listingId: "l1", file: jpeg() }),
    ).rejects.toMatchObject({ status: 0, code: "UPLOAD_FAILED" });
  });

  it("upload: an aborted PUT stays an abort", async () => {
    const controller = new AbortController();
    controller.abort();
    const abort = new DOMException("aborted", "AbortError");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, presigned())).mockRejectedValueOnce(abort);

    await expect(
      filesService.upload({
        kind: "photo",
        listingId: "l1",
        file: jpeg(),
        signal: controller.signal,
      }),
    ).rejects.toBe(abort);
  });

  it("upload: cancelled once the PUT finished → no commit", async () => {
    const controller = new AbortController();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, presigned())).mockImplementationOnce(() => {
      controller.abort();
      return Promise.resolve(new Response(null, { status: 200 }));
    });

    await expect(
      filesService.upload({
        kind: "photo",
        listingId: "l1",
        file: jpeg(),
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("upload: a failed presign stops before the PUT; 503 surfaces as STORAGE_NOT_CONFIGURED", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(503, {
        statusCode: 503,
        code: "STORAGE_NOT_CONFIGURED",
        message: "Object storage is not configured",
      }),
    );

    const error = await filesService
      .upload({ kind: "photo", listingId: "l1", file: jpeg() })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 503, code: "STORAGE_NOT_CONFIGURED" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("upload: a commit failure surfaces (FILE_NOT_UPLOADED)", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, presigned()))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(
        jsonResponse(400, { statusCode: 400, code: "FILE_NOT_UPLOADED", message: "No object" }),
      );

    await expect(
      filesService.upload({ kind: "photo", listingId: "l1", file: jpeg() }),
    ).rejects.toMatchObject({ status: 400, code: "FILE_NOT_UPLOADED" });
  });

  it("upload: the API's own type / size verdict becomes an UploadRejectedError", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, presigned()))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(
        jsonResponse(400, {
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "Too large",
          errors: [{ field: "sizeBytes", message: "Too large" }],
        }),
      );

    const error = await filesService
      .upload({ kind: "photo", listingId: "l1", file: jpeg() })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UploadRejectedError);
    expect(error).toMatchObject({ kind: "photo", reason: "size" });
    expect((error as Error).cause).toBeInstanceOf(ApiError);

    // A photo commit's entityId error is the 50-photo limit.
    const limit = () =>
      jsonResponse(400, {
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Limit",
        errors: [{ field: "entityId", message: "Photo limit reached for this listing." }],
      });
    fetchMock.mockResolvedValueOnce(limit());
    await expect(
      filesService.upload({ kind: "photo", listingId: "l1", file: jpeg() }),
    ).rejects.toMatchObject({ name: "UploadRejectedError", reason: "limit" });

    // Any other validation error stays an ApiError.
    fetchMock.mockResolvedValueOnce(limit());
    const logo = new File([new Uint8Array(2)], "logo.png", { type: "image/png" });
    await expect(
      filesService.upload({ kind: "logo", organizationId: "org1", file: logo }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("presignDownload POSTs the key (with ?organizationId= when given)", async () => {
    const signed = { url: "http://localhost:7004/doc?sig", expiresAt: "z" };
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, signed)));

    await expect(
      filesService.presignDownload("org1/listings/l1/documents/iban/u.pdf"),
    ).resolves.toEqual(signed);
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/files/presign-download`,
      method: "POST",
      body: { key: "org1/listings/l1/documents/iban/u.pdf" },
    });

    await filesService.presignDownload("k", "org1");
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/files/presign-download?organizationId=org1`);
  });

  it("presignDownload surfaces 404 FILE_NOT_FOUND", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(404, { statusCode: 404, code: "FILE_NOT_FOUND", message: "Missing" }),
    );
    await expect(filesService.presignDownload("k")).rejects.toMatchObject({
      status: 404,
      code: "FILE_NOT_FOUND",
    });
  });

  it("deleteListingPhoto DELETEs /listings/:id/photos/:photoId", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await expect(filesService.deleteListingPhoto("l 1", "p1")).resolves.toBeUndefined();
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/listings/l%201/photos/p1`,
      method: "DELETE",
      body: undefined,
    });
  });
});

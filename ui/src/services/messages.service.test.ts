import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { messagesService } = await import("@/services/messages.service");

const BASE = "http://localhost:7003/api";

describe("messagesService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(jsonResponse(200, { data: { id: "x" } })));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("listThreads GETs /messages/threads and returns the page with meta.unread", async () => {
    const page = { data: [], meta: { total: 0, page: 1, limit: 20, unread: 2 } };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page));

    await expect(messagesService.listThreads()).resolves.toEqual(page);
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/messages/threads`,
      method: "GET",
      body: undefined,
    });

    await messagesService.listThreads({ propertyId: "p1", page: 2, limit: 1 });
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/messages/threads?propertyId=p1&page=2&limit=1`);
  });

  it("getThread unwraps data", async () => {
    await expect(messagesService.getThread("t 1")).resolves.toEqual({ id: "x" });
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/messages/threads/t%201`);
  });

  it("listMessages GETs the thread's messages page", async () => {
    const page = { data: [], meta: { total: 0, page: 2, limit: 50 } };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page));

    await expect(messagesService.listMessages("t1", { page: 2, limit: 50 })).resolves.toEqual(page);
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/messages/threads/t1/messages?page=2&limit=50`);
  });

  it("startThread, send and markRead POST and unwrap data", async () => {
    const input = { propertyId: "p1", body: "Hello" };
    await expect(messagesService.startThread(input)).resolves.toEqual({ id: "x" });
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/messages/threads`,
      method: "POST",
      body: input,
    });

    await messagesService.send("t1", "Hi");
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/messages/threads/t1/messages`,
      method: "POST",
      body: { body: "Hi" },
    });

    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { data: { threadId: "t1", lastReadAt: "z" } }),
    );
    await expect(messagesService.markRead("t1")).resolves.toEqual({
      threadId: "t1",
      lastReadAt: "z",
    });
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/messages/threads/t1/read`,
      method: "POST",
      body: {},
    });
  });

  it("surfaces 422 NO_RECIPIENT as an ApiError code", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(422, { statusCode: 422, code: "NO_RECIPIENT", message: "No recipient" }),
    );

    const error = await messagesService
      .startThread({ propertyId: "p1", body: "x" })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 422, code: "NO_RECIPIENT" });
  });
});

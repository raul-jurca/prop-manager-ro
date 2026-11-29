import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, stubLocalStorage } from "@/test/memory-storage";
import type { ListingStatus } from "@/types/listing.types";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { listingsService } = await import("@/services/listings.service");
const { ApiError } = await import("@/lib/api-client");

const BASE = "http://localhost:7003/api";

const listing = (status: ListingStatus) => ({
  id: "l1",
  property_id: "p1",
  title: "Vila",
  status,
  assigned_agent_id: "a1",
  updated_at: "2026-11-29T10:00:00.000Z",
  ota_platforms: [],
});

describe("listingsService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  /** Answers GET /listings/l1 with `status`, then echoes every transition. */
  function serveFrom(status: ListingStatus) {
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      if (init.method === "POST") {
        const body = JSON.parse(init.body as string) as { status: ListingStatus };
        return Promise.resolve(jsonResponse(200, listing(body.status)));
      }
      if (url.endsWith("/checklist")) {
        return Promise.resolve(
          jsonResponse(200, [{ id: "general", label: "General", done: true }]),
        );
      }
      return Promise.resolve(jsonResponse(200, listing(status)));
    });
  }

  function postedStatuses(): string[] {
    return fetchMock.mock.calls
      .filter(([, init]) => (init as RequestInit).method === "POST")
      .map(([url, init]) => {
        expect(url).toBe(`${BASE}/listings/l1/transition`);
        return (JSON.parse((init as RequestInit).body as string) as { status: string }).status;
      });
  }

  it.each<[ListingStatus, ListingStatus[]]>([
    ["IN_PROGRESS", ["READY_FOR_APPROVAL", "PENDING_APPROVAL"]],
    ["RETURNED_TO_AGENT", ["IN_PROGRESS", "READY_FOR_APPROVAL", "PENDING_APPROVAL"]],
    ["DRAFT", ["IN_PROGRESS", "READY_FOR_APPROVAL", "PENDING_APPROVAL"]],
    ["READY_FOR_APPROVAL", ["PENDING_APPROVAL"]],
    ["PENDING_APPROVAL", []],
  ])("submitForApproval from %s posts %j", async (from, expected) => {
    serveFrom(from);

    const result = await listingsService.submitForApproval("l1");

    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/listings/l1`);
    expect(postedStatuses()).toEqual(expected);
    expect(result.status).toBe("PENDING_APPROVAL");
  });

  it("submitForApproval checks the checklist first and leaves the status alone when incomplete", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, listing("RETURNED_TO_AGENT")))
      .mockResolvedValueOnce(
        jsonResponse(200, [
          { id: "general", label: "General information", done: true },
          { id: "photos", label: "Photos", done: false },
        ]),
      );

    const error = await listingsService.submitForApproval("l1").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: "CHECKLIST_INCOMPLETE",
      body: { items: [{ id: "photos", label: "Photos" }] },
    });
    expect(fetchMock.mock.calls[1][0]).toBe(`${BASE}/listings/l1/checklist`);
    expect(postedStatuses()).toEqual([]);
  });

  it("submitForApproval surfaces the API's 422 ApiError with body.items", async () => {
    const items = [{ id: "photos", label: "Photos" }];
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, listing("IN_PROGRESS")))
      .mockResolvedValueOnce(jsonResponse(200, [{ id: "photos", label: "Photos", done: true }]))
      .mockResolvedValueOnce(
        jsonResponse(422, { code: "CHECKLIST_INCOMPLETE", message: "Checklist incomplete", items }),
      );

    const error = await listingsService.submitForApproval("l1").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 422, code: "CHECKLIST_INCOMPLETE", body: { items } });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("submitForApproval refuses a status with no path to PENDING_APPROVAL", async () => {
    serveFrom("LIVE");

    await expect(listingsService.submitForApproval("l1")).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
    expect(postedStatuses()).toEqual([]);
  });

  it("transitionStatus sends the reason when given", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, listing("SUSPENDED")));

    await listingsService.transitionStatus("l1", "SUSPENDED", "Owner asked to pause");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/listings/l1/transition`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      status: "SUSPENDED",
      reason: "Owner asked to pause",
    });
  });

  it("transitionStatus omits reason when absent", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, listing("IN_PROGRESS")));

    await listingsService.transitionStatus("l1", "IN_PROGRESS");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ status: "IN_PROGRESS" });
  });
});

import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api-client";
import {
  PHOTO_SLOTS,
  checklistFailures,
  checklistToSections,
  demoFormState,
  documentKeyFromKind,
  documentsFromDetail,
  emptyPhotoSlots,
  formStateFromDetail,
  photosFromDetail,
  placeDemoPhotos,
  requiredDocsProgress,
  toUpdateListingDto,
  unsavableFields,
} from "@/lib/listing-form";
import type { ListingDetail } from "@/types/listing.types";

const detail: ListingDetail = {
  id: "seed-listing-ready",
  property_id: "seed-property-1",
  title: "Bright apartment",
  status: "IN_PROGRESS",
  assigned_agent_id: "agent-1",
  updated_at: "2026-11-29T10:00:00.000Z",
  ota_platforms: [],
  assigned_agent_name: "Aria Agent",
  description: "A".repeat(210),
  houseRules: "No smoking, no parties, quiet hours.",
  defaultAvailability: "available",
  checkinInfo: "Self check-in with a key lockbox.",
  checkinDays: ["mon", "fri"],
  photos: [
    { id: "p2", url: "https://cdn/2.jpg", caption: null, position: 1 },
    { id: "p1", url: "https://cdn/1.jpg", caption: null, position: 0 },
  ],
  documents: [
    {
      id: "d1",
      kind: "contract",
      key: "org/listings/l1/documents/contract/a.pdf",
      fileName: "contract.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1,
      uploadedAt: "2026-11-29T10:00:00.000Z",
    },
    {
      id: "d2",
      kind: "poze_pro",
      key: "org/listings/l1/documents/poze_pro/b.pdf",
      fileName: "poze.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1,
      uploadedAt: "2026-11-29T10:00:00.000Z",
    },
  ],
  amenities: ["WiFi", "AC", "Sauna"],
  pricing: {
    minPrice: 200,
    defaultPrice: 280,
    cleaningFee: 80,
    cityTax: 10,
    weekendUplift: 30,
    currency: "EUR",
  },
  calendarBlocks: [
    {
      id: "cb1",
      startDate: "2026-12-24T00:00:00.000Z",
      endDate: "2026-12-26T00:00:00.000Z",
      reason: "Owner stay",
    },
  ],
};

const property = { city: "București", county: "București", address: "Str. Lipscani 1" };

describe("formStateFromDetail", () => {
  const state = formStateFromDetail(detail, property);

  it("loads the API content", () => {
    expect(state.title).toBe("Bright apartment");
    expect(state.description).toBe(detail.description);
    expect(state.houseRules).toBe(detail.houseRules);
    expect(state.calendar.defaultAvailability).toBe("available");
    expect(state.calendar.checkinInfo).toBe(detail.checkinInfo);
    expect(state.calendar.checkinDays).toMatchObject({ mon: true, tue: false, fri: true });
    expect(state.city).toBe("București");
  });

  it("orders photos by position and pads to the slot count", () => {
    expect(state.photos.slice(0, 2)).toEqual(["https://cdn/1.jpg", "https://cdn/2.jpg"]);
    expect(state.photos).toHaveLength(PHOTO_SLOTS);
  });

  it("maps document kinds to UI keys (poze_pro -> poze-pro)", () => {
    expect(state.documents.contract).toEqual({
      fileName: "contract.pdf",
      uploadedAt: "2026-11-29T10:00:00.000Z",
      key: "org/listings/l1/documents/contract/a.pdf",
      sizeBytes: 1,
    });
    expect(state.documents["poze-pro"]).toEqual({
      fileName: "poze.pdf",
      uploadedAt: "2026-11-29T10:00:00.000Z",
      key: "org/listings/l1/documents/poze_pro/b.pdf",
      sizeBytes: 1,
    });
    expect(state.documents.buletin).toBeNull();
  });

  it("documentsFromDetail has every REQUIRED_DOCS key and ignores unknown kinds", () => {
    const docs = documentsFromDetail({
      ...detail,
      documents: [{ ...detail.documents[0], kind: "cadastru" }],
    });
    expect(Object.keys(docs)).toHaveLength(7);
    expect(Object.values(docs).every((d) => d === null)).toBe(true);
    expect(docs).not.toHaveProperty("cadastru");
  });

  it("keeps amenity keys outside the default list", () => {
    expect(state.amenities).toMatchObject({ WiFi: true, AC: true, Sauna: true, Pool: false });
  });

  it("leaves the default availability unset when the API has none", () => {
    const s = formStateFromDetail({ ...detail, defaultAvailability: null });
    expect(s.calendar.defaultAvailability).toBe("");
    expect(toUpdateListingDto(s).defaultAvailability).toBeUndefined();
  });
});

describe("toUpdateListingDto", () => {
  it("round-trips the API-backed fields of a loaded listing", () => {
    expect(toUpdateListingDto(formStateFromDetail(detail, property))).toEqual({
      title: "Bright apartment",
      description: detail.description,
      houseRules: detail.houseRules,
      defaultAvailability: "available",
      checkinInfo: detail.checkinInfo,
      checkinDays: ["mon", "fri"],
      amenities: ["WiFi", "AC", "Sauna"],
      pricing: {
        minPrice: 200,
        defaultPrice: 280,
        cleaningFee: 80,
        cityTax: 10,
        weekendUplift: 30,
        currency: "EUR",
      },
      calendarBlocks: [
        {
          startDate: "2026-12-24T00:00:00.000Z",
          endDate: "2026-12-26T00:00:00.000Z",
          reason: "Owner stay",
        },
      ],
    });
  });

  it("never sends UI-only fields or a status", () => {
    const dto = toUpdateListingDto(demoFormState("Demo", property));
    for (const key of ["tagline", "street", "offerType", "status", "photos", "documents"]) {
      expect(dto).not.toHaveProperty(key);
    }
  });

  it("sends whole-number prices and omits pricing while a required price is empty or invalid", () => {
    const state = formStateFromDetail(detail);
    state.pricing = { ...state.pricing, minPrice: "199", weekendEnabled: false };
    expect(toUpdateListingDto(state).pricing).toMatchObject({ minPrice: 199, weekendUplift: 0 });

    for (const cleaningFee of ["", "-5", "12.5"]) {
      state.pricing = { ...state.pricing, cleaningFee };
      expect(toUpdateListingDto(state)).not.toHaveProperty("pricing");
    }
  });

  it("stores the weekend price as the uplift over the default price", () => {
    const state = formStateFromDetail(detail);
    expect(state.pricing).toMatchObject({ weekendEnabled: true, weekendPrice: "310" });
    state.pricing = { ...state.pricing, weekendPrice: "250" };
    expect(toUpdateListingDto(state).pricing?.weekendUplift).toBe(0);
  });

  it("omits an empty title and trims the rest", () => {
    const state = formStateFromDetail(detail);
    expect(toUpdateListingDto({ ...state, title: "   " })).not.toHaveProperty("title");
    expect(toUpdateListingDto({ ...state, title: " Loft " }).title).toBe("Loft");
  });

  it("sends a period without a label without a reason", () => {
    const state = formStateFromDetail(detail);
    state.calendar = {
      ...state.calendar,
      blockedPeriods: [{ id: "x", start: "2027-01-02", end: "2027-01-03" }],
    };
    expect(toUpdateListingDto(state).calendarBlocks).toEqual([
      { startDate: "2027-01-02T00:00:00.000Z", endDate: "2027-01-03T00:00:00.000Z" },
    ]);
  });
});

describe("unsavableFields", () => {
  it("is empty for an untouched or complete form", () => {
    expect(unsavableFields(formStateFromDetail(detail))).toEqual([]);
    expect(unsavableFields(formStateFromDetail({ ...detail, pricing: null }))).toEqual([]);
  });

  it("lists a blank title and started-but-invalid pricing", () => {
    const state = formStateFromDetail({ ...detail, pricing: null });
    state.title = " ";
    state.pricing = { ...state.pricing, defaultPrice: "300" };
    expect(unsavableFields(state)).toEqual(["title", "pricing"]);
  });
});

describe("document kind mapping", () => {
  it("maps API kinds to UI keys", () => {
    expect(documentKeyFromKind("poze_pro")).toBe("poze-pro");
    expect(documentKeyFromKind("contract")).toBe("contract");
  });
});

describe("checklistToSections", () => {
  it("marks a section done only when its server item is done", () => {
    const sections = checklistToSections([
      { id: "general", label: "General information", done: true },
      { id: "photos", label: "Photos", done: false },
      { id: "unknown", label: "Other", done: true },
    ]);
    expect(sections).toEqual({
      general: true,
      photos: false,
      amenities: false,
      pricing: false,
      rules: false,
      calendar: false,
      documents: false,
    });
  });
});

describe("checklistFailures", () => {
  it("returns the failing items of a CHECKLIST_INCOMPLETE error", () => {
    const error = new ApiError(422, "Listing checklist is incomplete.", {
      code: "CHECKLIST_INCOMPLETE",
      body: { items: [{ id: "photos", label: "Photos" }, { bogus: true }] },
    });
    expect(checklistFailures(error)).toEqual([{ id: "photos", label: "Photos" }]);
  });

  it("returns null for other errors", () => {
    expect(checklistFailures(new ApiError(409, "nope", { code: "INVALID_TRANSITION" }))).toBeNull();
    expect(checklistFailures(new Error("boom"))).toBeNull();
  });
});

describe("photo grid helpers", () => {
  it("emptyPhotoSlots fills up to the default slots, then keeps one add tile", () => {
    expect(emptyPhotoSlots(0)).toBe(PHOTO_SLOTS);
    expect(emptyPhotoSlots(3)).toBe(PHOTO_SLOTS - 3);
    expect(emptyPhotoSlots(PHOTO_SLOTS)).toBe(1);
    expect(emptyPhotoSlots(23)).toBe(1);
  });

  it("emptyPhotoSlots hides the add tiles at the 50-photo limit", () => {
    expect(emptyPhotoSlots(49)).toBe(1);
    expect(emptyPhotoSlots(50)).toBe(0);
    expect(emptyPhotoSlots(51)).toBe(0);
  });

  it("placeDemoPhotos fills the empty slots first, then appends", () => {
    const slots = ["a", null, "c", null];
    expect(placeDemoPhotos(slots, ["x", "y", "z"])).toEqual(["a", "x", "c", "y", "z"]);
    expect(slots).toEqual(["a", null, "c", null]);
  });

  it("demo documents carry a key, so download works through the mock store", () => {
    const docs = demoFormState("Demo").documents;
    expect(docs.contract?.key).toMatch(/^mock\/document\//);
  });
});

describe("detail helpers", () => {
  it("photosFromDetail orders by position without mutating the detail", () => {
    expect(photosFromDetail(detail).map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(detail.photos[0].id).toBe("p2");
  });

  it("requiredDocsProgress counts only the required documents", () => {
    const docs = documentsFromDetail(detail); // contract (required) + poze-pro (optional)
    expect(requiredDocsProgress(docs)).toEqual({ uploaded: 1, total: 5 });
  });
});

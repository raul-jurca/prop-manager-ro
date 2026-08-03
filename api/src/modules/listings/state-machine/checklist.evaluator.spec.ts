import { ChecklistEvaluator, ChecklistInput, REQUIRED_DOC_KINDS } from "./checklist.evaluator";

function complete(): ChecklistInput {
  return {
    title: "Sunny apartment in the old town",
    description: "x".repeat(200),
    houseRules: "No smoking indoors. Quiet hours after 22:00.",
    defaultAvailability: "available",
    checkinInfo: "Self check-in with a lockbox by the door.",
    checkinDays: ["mon", "tue", "wed"],
    photos: Array.from({ length: 10 }, (_, i) => ({ id: `p${i}` })),
    amenities: [{ key: "WiFi" }, { key: "Parking" }, { key: "AC" }],
    documents: REQUIRED_DOC_KINDS.map((kind) => ({ kind })),
    pricing: { minPrice: 100, defaultPrice: 200, cleaningFee: 80, cityTax: 5 },
  };
}

function itemsById(input: ChecklistInput): Record<string, boolean> {
  return new ChecklistEvaluator()
    .evaluate(input)
    .reduce<Record<string, boolean>>((acc, i) => ({ ...acc, [i.id]: i.done }), {});
}

describe("ChecklistEvaluator", () => {
  const evaluator = new ChecklistEvaluator();

  it("returns the 7 sections in canonical order with labels", () => {
    const items = evaluator.evaluate(complete());
    expect(items.map((i) => i.id)).toEqual([
      "general",
      "photos",
      "amenities",
      "pricing",
      "rules",
      "calendar",
      "documents",
    ]);
    items.forEach((i) => expect(typeof i.label).toBe("string"));
  });

  it("marks every section done for a complete listing", () => {
    expect(evaluator.evaluate(complete()).every((i) => i.done)).toBe(true);
  });

  // general
  it("general: not done when title is blank", () => {
    expect(itemsById({ ...complete(), title: "   " }).general).toBe(false);
  });
  it("general: not done when description < 200 chars", () => {
    expect(itemsById({ ...complete(), description: "x".repeat(199) }).general).toBe(false);
  });
  it("general: done at exactly 200 chars", () => {
    expect(itemsById({ ...complete(), description: "x".repeat(200) }).general).toBe(true);
  });

  // photos
  it("photos: not done with 9 photos, done with 10", () => {
    expect(
      itemsById({ ...complete(), photos: Array.from({ length: 9 }, (_, i) => ({ id: `p${i}` })) })
        .photos,
    ).toBe(false);
    expect(itemsById(complete()).photos).toBe(true);
  });

  // amenities
  it("amenities: not done with 2, done with 3", () => {
    expect(
      itemsById({ ...complete(), amenities: [{ key: "WiFi" }, { key: "AC" }] }).amenities,
    ).toBe(false);
    expect(itemsById(complete()).amenities).toBe(true);
  });

  // pricing
  it("pricing: not done when pricing row is missing", () => {
    expect(itemsById({ ...complete(), pricing: null }).pricing).toBe(false);
  });
  it("pricing: not done when minPrice is 0", () => {
    expect(
      itemsById({
        ...complete(),
        pricing: { minPrice: 0, defaultPrice: 200, cleaningFee: 80, cityTax: 5 },
      }).pricing,
    ).toBe(false);
  });
  it("pricing: not done when defaultPrice is 0", () => {
    expect(
      itemsById({
        ...complete(),
        pricing: { minPrice: 100, defaultPrice: 0, cleaningFee: 80, cityTax: 5 },
      }).pricing,
    ).toBe(false);
  });
  it("pricing: not done when cleaningFee or cityTax is null", () => {
    expect(
      itemsById({
        ...complete(),
        pricing: { minPrice: 100, defaultPrice: 200, cleaningFee: null, cityTax: 5 },
      }).pricing,
    ).toBe(false);
    expect(
      itemsById({
        ...complete(),
        pricing: { minPrice: 100, defaultPrice: 200, cleaningFee: 80, cityTax: null },
      }).pricing,
    ).toBe(false);
  });
  it("pricing: done when fees are 0 (present, not null)", () => {
    expect(
      itemsById({
        ...complete(),
        pricing: { minPrice: 100, defaultPrice: 200, cleaningFee: 0, cityTax: 0 },
      }).pricing,
    ).toBe(true);
  });

  // rules
  it("rules: not done at exactly 20 chars, done at 21", () => {
    expect(itemsById({ ...complete(), houseRules: "x".repeat(20) }).rules).toBe(false);
    expect(itemsById({ ...complete(), houseRules: "x".repeat(21) }).rules).toBe(true);
  });

  // calendar
  it("calendar: not done when defaultAvailability is null", () => {
    expect(itemsById({ ...complete(), defaultAvailability: null }).calendar).toBe(false);
  });
  it("calendar: not done with no check-in days", () => {
    expect(itemsById({ ...complete(), checkinDays: [] }).calendar).toBe(false);
  });
  it("calendar: not done when checkinInfo < 20 chars, done at 20", () => {
    expect(itemsById({ ...complete(), checkinInfo: "x".repeat(19) }).calendar).toBe(false);
    expect(itemsById({ ...complete(), checkinInfo: "x".repeat(20) }).calendar).toBe(true);
  });

  // documents
  it("documents: not done when a required kind is missing", () => {
    expect(
      itemsById({
        ...complete(),
        documents: [
          { kind: "contract" },
          { kind: "autorizatie" },
          { kind: "energetic" },
          { kind: "buletin" },
        ],
      }).documents,
    ).toBe(false);
  });
  it("documents: done with all 5 required even without optionals", () => {
    expect(
      itemsById({ ...complete(), documents: REQUIRED_DOC_KINDS.map((kind) => ({ kind })) })
        .documents,
    ).toBe(true);
  });
  it("documents: still done when optional kinds are also present", () => {
    expect(
      itemsById({
        ...complete(),
        documents: [...REQUIRED_DOC_KINDS, "asigurare", "poze_pro"].map((kind) => ({ kind })),
      }).documents,
    ).toBe(true);
  });
});

import { Injectable } from "@nestjs/common";

export const REQUIRED_PHOTOS = 10;
export const MIN_DESCRIPTION_CHARS = 200;
export const MIN_AMENITIES = 3;
export const MIN_HOUSE_RULES_CHARS = 20; // rule uses strict ">"
export const MIN_CHECKIN_INFO_CHARS = 20; // rule uses ">="

/** Required DocumentKind values (asigurare, poze_pro are optional). */
export const REQUIRED_DOC_KINDS = [
  "contract",
  "autorizatie",
  "energetic",
  "buletin",
  "iban",
] as const;

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

/** The minimal listing projection the evaluator reads. */
export interface ChecklistInput {
  title: string;
  description: string;
  houseRules: string;
  defaultAvailability: string | null;
  checkinInfo: string;
  checkinDays: string[];
  photos: { id: string }[];
  amenities: { key: string }[];
  documents: { kind: string }[];
  pricing: {
    minPrice: number;
    defaultPrice: number;
    cleaningFee: number | null;
    cityTax: number | null;
  } | null;
}

@Injectable()
export class ChecklistEvaluator {
  evaluate(listing: ChecklistInput): ChecklistItem[] {
    const generalDone =
      listing.title.trim().length > 0 && listing.description.trim().length >= MIN_DESCRIPTION_CHARS;

    const photosDone = listing.photos.length >= REQUIRED_PHOTOS;

    const amenitiesDone = listing.amenities.length >= MIN_AMENITIES;

    const pricingDone =
      listing.pricing !== null &&
      listing.pricing.minPrice > 0 &&
      listing.pricing.defaultPrice > 0 &&
      listing.pricing.cleaningFee !== null &&
      listing.pricing.cityTax !== null;

    const rulesDone = listing.houseRules.trim().length > MIN_HOUSE_RULES_CHARS;

    const calendarDone =
      listing.defaultAvailability !== null &&
      listing.checkinDays.length >= 1 &&
      listing.checkinInfo.trim().length >= MIN_CHECKIN_INFO_CHARS;

    const uploaded = new Set(listing.documents.map((d) => d.kind));
    const documentsDone = REQUIRED_DOC_KINDS.every((kind) => uploaded.has(kind));

    return [
      { id: "general", label: "General information", done: generalDone },
      { id: "photos", label: "Photos", done: photosDone },
      { id: "amenities", label: "Amenities", done: amenitiesDone },
      { id: "pricing", label: "Pricing", done: pricingDone },
      { id: "rules", label: "House rules", done: rulesDone },
      { id: "calendar", label: "Calendar & check-in", done: calendarDone },
      { id: "documents", label: "Documents", done: documentsDone },
    ];
  }
}

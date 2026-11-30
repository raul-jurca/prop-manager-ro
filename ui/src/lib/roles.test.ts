import { describe, expect, it } from "vitest";
import en from "@/locales/en.json";
import ro from "@/locales/ro.json";
import { LEGACY_PATHS } from "@/lib/legacy-routes";
import { ROLE_NAV, ROLE_ORDER } from "@/lib/roles";

const items = ROLE_ORDER.flatMap((role) => ROLE_NAV[role].map((item) => ({ role, item })));

describe("ROLE_NAV", () => {
  it.each(items)("$role $item.to is not a legacy redirect", ({ item }) => {
    expect(LEGACY_PATHS as readonly string[]).not.toContain(item.to);
  });

  it.each(items)("$role $item.to has its label and caption in en + ro", ({ item }) => {
    for (const locale of [en, ro]) {
      expect(locale).toHaveProperty(item.labelKey, expect.any(String));
      if (item.captionKey) expect(locale).toHaveProperty(item.captionKey, expect.any(String));
    }
  });
});

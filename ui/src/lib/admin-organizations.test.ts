import { describe, expect, it } from "vitest";
import { filterAdminOrganizations } from "@/lib/admin-organizations";
import type { SystemOrganization } from "@/types/organization.types";

function org(over: Partial<SystemOrganization>): SystemOrganization {
  return {
    id: "o",
    name: "Org",
    cui: "RO1",
    contactEmail: "a@b.ro",
    plan: "Basic",
    status: "ACTIVE",
    ...over,
  } as SystemOrganization;
}

const list = [
  org({ id: "1", name: "Vila Oana SRL", cui: "RO123", plan: "Pro", status: "ACTIVE" }),
  org({ id: "2", name: "Sunset", contactEmail: "office@sunset.ro", status: "SUSPENDED" }),
  org({ id: "3", name: "Delta", plan: "Enterprise", status: "PENDING" }),
];

const all = { search: "", status: "ALL", plan: "ALL" } as const;

describe("filterAdminOrganizations", () => {
  it("returns everything with no filter", () => {
    expect(filterAdminOrganizations(list, all)).toHaveLength(3);
  });

  it("filters by status and plan", () => {
    expect(filterAdminOrganizations(list, { ...all, status: "PENDING" }).map((o) => o.id)).toEqual([
      "3",
    ]);
    expect(filterAdminOrganizations(list, { ...all, plan: "Pro" }).map((o) => o.id)).toEqual(["1"]);
  });

  it("searches name, CUI and contact email case-insensitively", () => {
    expect(filterAdminOrganizations(list, { ...all, search: "vila" }).map((o) => o.id)).toEqual([
      "1",
    ]);
    expect(filterAdminOrganizations(list, { ...all, search: "ro123" }).map((o) => o.id)).toEqual([
      "1",
    ]);
    expect(
      filterAdminOrganizations(list, { ...all, search: " OFFICE@ " }).map((o) => o.id),
    ).toEqual(["2"]);
  });
});

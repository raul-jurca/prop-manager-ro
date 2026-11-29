import { Prisma } from "@prisma/client";
import { getTenantStore } from "./tenant-context";

/** Models that carry an `organization_id` column and must be tenant-filtered. */
export const TENANT_SCOPED_MODELS: ReadonlySet<string> = new Set([
  "TenantBranding",
  "Property",
  "Listing",
  "ListingPhoto",
  "ListingDocument",
  "ListingAmenity",
  "ListingPricing",
  "ListingCalendarBlock",
  "ListingStatusTransition",
  "Booking",
  "OtaSync",
  "MessageThread",
  "Message",
  "Notification",
]);

type UnknownRecord = Record<string, unknown>;

/** Merge the current tenant's organization_id into a `where` object (no-op under bypass). */
export function buildTenantWhere(where: UnknownRecord | undefined): UnknownRecord {
  const store = getTenantStore();
  const base = where ?? {};
  if (!store || store.bypass || store.organizationId === null) {
    return base;
  }
  return { ...base, organization_id: store.organizationId };
}

const READ_OPS = new Set(["findFirst", "findFirstOrThrow", "findMany", "count", "aggregate"]);
const WRITE_WHERE_OPS = new Set(["updateMany", "deleteMany"]);

export const tenantExtension = Prisma.defineExtension({
  name: "tenant-guard",
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        const store = getTenantStore();
        const scoped = TENANT_SCOPED_MODELS.has(model);
        if (!scoped || !store || store.bypass || store.organizationId === null) {
          return query(args);
        }
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- needed by tsc: Prisma's args union has no common `where`/`data`
        const a = args as UnknownRecord;
        if (READ_OPS.has(operation) || WRITE_WHERE_OPS.has(operation)) {
          a.where = buildTenantWhere(a.where as UnknownRecord | undefined);
        } else if (operation === "create") {
          const data = (a.data as UnknownRecord) ?? {};
          if (data.organization_id === undefined) {
            data.organization_id = store.organizationId;
          }
          a.data = data;
        } else if (operation === "createMany") {
          const data: unknown = a.data;
          if (Array.isArray(data)) {
            a.data = data.map((row) => {
              const r = row as UnknownRecord;
              return r.organization_id === undefined
                ? { ...r, organization_id: store.organizationId }
                : r;
            });
          }
        }
        return query(a);
      },
    },
  },
});

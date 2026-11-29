import { Prisma } from "@prisma/client";

/**
 * Locks the tenant's property row `FOR UPDATE` inside `tx`, so concurrent writes that depend on
 * one property (booking overlap checks, thread find-or-create) serialise. False when the
 * property is not in the organization.
 */
export async function lockTenantProperty(
  tx: Prisma.TransactionClient,
  organizationId: string,
  propertyId: string,
): Promise<boolean> {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Property"
    WHERE id = ${propertyId} AND organization_id = ${organizationId}
    FOR UPDATE`;
  return locked.length > 0;
}

/**
 * Same as `lockTenantProperty` for a listing row: serialises writes that depend on one listing
 * (photo limit / position, the per-kind document). False when the listing is not in the org.
 */
export async function lockTenantListing(
  tx: Prisma.TransactionClient,
  organizationId: string,
  listingId: string,
): Promise<boolean> {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Listing"
    WHERE id = ${listingId} AND organization_id = ${organizationId}
    FOR UPDATE`;
  return locked.length > 0;
}

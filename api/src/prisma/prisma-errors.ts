import { Prisma } from "@prisma/client";

/**
 * True for a Prisma unique-constraint violation (P2002). With `field`, only when the violated
 * constraint covers that column (`meta.target` is the column list, or the index name).
 */
export function isUniqueViolation(err: unknown, field?: string): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") {
    return false;
  }
  if (!field) return true;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes(field);
  return typeof target === "string" && target.includes(field);
}

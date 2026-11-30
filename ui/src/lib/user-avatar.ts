import { USE_MOCKS } from "@/lib/use-mocks";
import { mockAvatarFor } from "@/data/mock-files";
import type { User } from "@/types/user.types";

/**
 * The URL to show as a user's avatar, or `null` for the initials fallback. Demo mode prefers an
 * avatar uploaded in this tab (the mock store) over the seeded `avatarUrl`.
 */
export function userAvatarUrl(user: Pick<User, "id" | "avatarUrl">): string | null {
  if (USE_MOCKS) return mockAvatarFor(user.id) ?? user.avatarUrl ?? null;
  return user.avatarUrl ?? null;
}

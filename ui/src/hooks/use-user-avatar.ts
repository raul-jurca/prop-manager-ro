import { useCallback, useSyncExternalStore } from "react";
import { subscribeMockAvatars } from "@/data/mock-files";
import { userAvatarUrl } from "@/lib/user-avatar";
import type { User } from "@/types/user.types";

/**
 * `userAvatarUrl(user)` that re-renders when a demo avatar is uploaded (the mock store notifies;
 * in real mode a new avatar arrives through the session user / user queries instead).
 */
export function useUserAvatarUrl(user: Pick<User, "id" | "avatarUrl">): string | null {
  const { id, avatarUrl } = user;
  const snapshot = useCallback(() => userAvatarUrl({ id, avatarUrl }), [id, avatarUrl]);
  return useSyncExternalStore(subscribeMockAvatars, snapshot, snapshot);
}

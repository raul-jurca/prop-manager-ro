import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useUserAvatarUrl } from "@/hooks/use-user-avatar";
import type { User } from "@/types/user.types";

interface UserAvatarProps {
  user: Pick<User, "id" | "name" | "avatarUrl" | "avatar_initials">;
  className?: string;
  fallbackClassName?: string;
}

/** A user's uploaded avatar (`useUserAvatarUrl`), else their initials. */
export function UserAvatar({ user, className, fallbackClassName }: UserAvatarProps) {
  const avatarUrl = useUserAvatarUrl(user);
  return (
    <Avatar className={className}>
      {avatarUrl && <AvatarImage src={avatarUrl} alt={user.name} className="object-cover" />}
      <AvatarFallback className={fallbackClassName}>{user.avatar_initials}</AvatarFallback>
    </Avatar>
  );
}

import { useAuth } from "@/lib/auth-context";
import { ROLES } from "@/lib/roles";
import { Badge } from "@/components/ui/badge";
import { NotificationsBell } from "@/components/layout/notifications-bell";
import { MobileSidebarTrigger } from "@/components/layout/sidebar";

export function Topbar() {
  const { role } = useAuth();
  const meta = ROLES[role];

  return (
    <header className="h-16 shrink-0 flex items-center justify-between gap-2 sm:gap-4 border-b border-border bg-background px-3 sm:px-4 md:px-6">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <MobileSidebarTrigger />
        <h1 className="text-sm sm:text-base font-semibold text-foreground truncate">
          {meta.label}
        </h1>
        <Badge variant="secondary" className="hidden sm:inline-flex">
          Demo
        </Badge>
      </div>

      <div className="flex items-center gap-2">
        <NotificationsBell />
      </div>
    </header>
  );
}

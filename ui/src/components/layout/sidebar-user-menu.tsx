import { useAuth } from "@/lib/auth-context";
import { USE_MOCKS } from "@/lib/use-mocks";
import { ROLE_ORDER, type Role } from "@/lib/roles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Check, ChevronUp, LogOut, Settings, UserCog } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useAppTranslation } from "@/hooks/use-app-translation";

export function SidebarUserMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { role, setRole, currentUser, organization, logout } = useAuth();
  const { t } = useAppTranslation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    onNavigate?.();
    navigate({ to: "/login" });
  };

  return (
    <div className="px-3 py-3 border-t border-sidebar-border">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="group relative w-full flex flex-col items-center justify-center gap-2 rounded-lg px-3 py-4 text-center text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground transition-all duration-150"
            aria-label={t("auth.accountMenu", "Account menu")}
          >
            <ChevronUp className="absolute top-2 right-2 h-3.5 w-3.5 text-sidebar-foreground/50" />
            <Avatar className="h-11 w-11 shrink-0 ring-1 ring-sidebar-border">
              <AvatarFallback className="bg-primary text-primary-foreground text-sm font-medium">
                {currentUser.avatar_initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col items-center leading-tight w-full px-1">
              <span className="block truncate max-w-full text-sm font-medium text-sidebar-foreground">
                {currentUser.name}
              </span>
              <span className="block truncate max-w-full text-[11px] text-sidebar-foreground/60 mt-0.5">
                {organization?.name ?? currentUser.email}
              </span>
            </div>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-60">
          <DropdownMenuLabel className="font-normal">
            <div className="font-medium text-sm">{currentUser.name}</div>
            <div className="text-xs text-muted-foreground truncate">{currentUser.email}</div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/settings/profile" onClick={onNavigate} className="cursor-pointer">
              <Settings className="h-4 w-4 mr-2" />
              {t("auth.accountSettings")}
            </Link>
          </DropdownMenuItem>
          {USE_MOCKS && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="cursor-pointer">
                <UserCog className="h-4 w-4 mr-2" />
                {t("auth.switchRole")}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-64">
                {ROLE_ORDER.map((r: Role) => {
                  const active = r === role;
                  return (
                    <DropdownMenuItem
                      key={r}
                      onSelect={() => setRole(r)}
                      className="flex items-start gap-2 py-2"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm">{t(`roles.${r}`)}</span>
                          {active && <Check className="h-3.5 w-3.5 text-primary" />}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">
                          {t(`roleDescriptions.${r}`)}
                        </div>
                      </div>
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={handleLogout} className="text-destructive cursor-pointer">
            <LogOut className="h-4 w-4 mr-2" />
            {t("auth.logout")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

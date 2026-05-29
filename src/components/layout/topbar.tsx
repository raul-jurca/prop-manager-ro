import { useAuth } from "@/lib/auth-context";
import { ROLES, ROLE_ORDER, type Role } from "@/lib/roles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ChevronDown, Check, Settings, LogOut } from "lucide-react";
import { NotificationsBell } from "@/components/layout/notifications-bell";
import { MobileSidebarTrigger } from "@/components/layout/sidebar";
import { Link, useNavigate } from "@tanstack/react-router";
import { useAppTranslation } from "@/hooks/use-app-translation";

export function Topbar() {
  const { role, setRole, currentUser, organization, logout } = useAuth();
  const navigate = useNavigate();
  const { t } = useAppTranslation();
  const meta = ROLES[role];

  const handleLogout = () => {
    logout();
    navigate({ to: "/login" });
  };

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
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-2">
              <span className="hidden sm:inline text-xs text-muted-foreground">
                Rol:
              </span>
              <span className="font-medium">{meta.shortLabel}</span>
              <ChevronDown className="h-4 w-4 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuLabel>Schimbă rolul (demo)</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {ROLE_ORDER.map((r: Role) => {
              const m = ROLES[r];
              const active = r === role;
              return (
                <DropdownMenuItem
                  key={r}
                  onSelect={() => setRole(r)}
                  className="flex items-start gap-3 py-2"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm">{m.label}</span>
                      {active && (
                        <Check className="h-3.5 w-3.5 text-primary" />
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {m.description}
                    </div>
                  </div>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>

        <NotificationsBell />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2 pl-2 border-l border-border cursor-pointer hover:opacity-80 transition-opacity">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                  {currentUser.avatar_initials}
                </AvatarFallback>
              </Avatar>
              <div className="hidden md:block text-xs leading-tight text-left">
                <div className="font-medium text-foreground">{currentUser.name}</div>
                <div className="text-muted-foreground">
                  {organization?.name ?? currentUser.email}
                </div>
              </div>
              <ChevronDown className="h-4 w-4 opacity-60 hidden md:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="font-medium text-sm">{currentUser.name}</div>
              <div className="text-xs text-muted-foreground truncate">
                {currentUser.email}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/settings/profile" className="cursor-pointer">
                <Settings className="h-4 w-4 mr-2" />
                Setări cont
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={handleLogout}
              className="text-destructive cursor-pointer"
            >
              <LogOut className="h-4 w-4 mr-2" />
              {t("auth.logout")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

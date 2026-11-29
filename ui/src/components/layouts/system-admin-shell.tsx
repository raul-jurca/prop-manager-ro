import { type ReactNode } from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Activity,
  Building2,
  Users,
  MonitorSmartphone,
  Settings2,
  ScrollText,
  Terminal,
  ShieldCheck,
  AlertTriangle,
  Bell,
  LogOut,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useAppTranslation } from "@/hooks/use-app-translation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface NavLink {
  to: string;
  labelKey: string;
  icon: LucideIcon;
}

interface NavSection {
  labelKey?: string;
  items: NavLink[];
}

const SECTIONS: NavSection[] = [
  {
    items: [
      { to: "/system/dashboard", labelKey: "system.dashboard", icon: LayoutDashboard },
      { to: "/system/activity", labelKey: "system.activityFeed", icon: Activity },
    ],
  },
  {
    labelKey: "system.infrastructure",
    items: [
      { to: "/system/organizations", labelKey: "system.organizations.title", icon: Building2 },
      { to: "/system/users", labelKey: "system.allUsers", icon: Users },
      { to: "/system/sessions", labelKey: "system.sessionsNav", icon: MonitorSmartphone },
    ],
  },
  {
    labelKey: "system.platform",
    items: [
      { to: "/system/settings", labelKey: "system.platformSettings", icon: Settings2 },
      { to: "/system/audit", labelKey: "system.auditTrail", icon: ScrollText },
      { to: "/system/logs", labelKey: "system.systemLogs", icon: Terminal },
    ],
  },
  {
    labelKey: "system.security",
    items: [
      { to: "/system/access-control", labelKey: "system.accessControl", icon: ShieldCheck },
      { to: "/system/security", labelKey: "system.securityEvents", icon: AlertTriangle },
    ],
  },
];

function SidebarLink({ to, labelKey, icon: Icon, active }: NavLink & { active: boolean }) {
  const { t } = useAppTranslation();
  return (
    <Link
      to={to}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
        active
          ? "bg-red-500/10 text-red-300 border-l-2 border-red-500 pl-[10px]"
          : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{t(labelKey)}</span>
    </Link>
  );
}

function SystemSidebar() {
  const { t } = useAppTranslation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate({ to: "/login" });
  };

  return (
    <aside className="hidden md:flex w-[260px] shrink-0 flex-col bg-slate-900 text-slate-200 border-r border-slate-800">
      {/* Brand */}
      <div className="px-5 pt-5 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-md bg-red-500/15 border border-red-500/40 flex items-center justify-center">
            <ShieldAlert className="h-4 w-4 text-red-400" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-100 leading-tight">
              {t("app.brand")}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-red-500 font-semibold">
              {t("system.systemLabel")}
            </div>
          </div>
        </div>
        <div className="mt-3 inline-flex items-center gap-1 rounded-full bg-red-500/15 border border-red-500/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-red-300">
          <ShieldAlert className="h-3 w-3" />
          {t("roles.SYSTEM_ADMINISTRATOR")}
        </div>
      </div>

      {/* Nav */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {SECTIONS.map((section, idx) => (
          <div key={idx}>
            {section.labelKey && (
              <div className="px-2 pb-2 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                {t(section.labelKey)}
              </div>
            )}
            <nav className="space-y-1">
              {section.items.map((item) => (
                <SidebarLink
                  key={item.to}
                  {...item}
                  active={pathname === item.to || pathname.startsWith(item.to + "/")}
                />
              ))}
            </nav>
          </div>
        ))}
      </div>

      {/* User footer */}
      <div className="border-t border-slate-800 p-3 space-y-2">
        <div className="flex items-center gap-2 px-1 py-1">
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-red-500/20 text-red-300 text-xs">
              {currentUser.avatar_initials}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 text-xs leading-tight">
            <div className="font-medium text-slate-100 truncate">{t("system.systemAdmin")}</div>
            <div className="text-slate-500">{t("system.platformLevel")}</div>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleLogout}
          className="w-full justify-start text-slate-400 hover:text-red-300 hover:bg-red-500/10"
        >
          <LogOut className="h-4 w-4 mr-2" />
          {t("auth.logout")}
        </Button>
      </div>
    </aside>
  );
}

function SystemTopbar() {
  const { t } = useAppTranslation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { currentUser } = useAuth();

  const allItems = SECTIONS.flatMap((s) => s.items);
  const current = allItems.find((i) => pathname === i.to || pathname.startsWith(i.to + "/"));

  return (
    <header className="h-16 shrink-0 flex items-center justify-between gap-4 border-b border-slate-800 bg-slate-950 px-4 md:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <span className="inline-flex items-center gap-1 rounded bg-red-500 text-white text-[10px] font-bold tracking-wider px-2 py-0.5">
          <ShieldAlert className="h-3 w-3" />
          {t("system.systemBadge")}
        </span>
        <div className="text-sm text-slate-300 truncate">
          <span className="text-slate-500">/ </span>
          <span className="font-medium">
            {current ? t(current.labelKey) : t("system.dashboard")}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          aria-label={t("nav.notifications")}
        >
          <Bell className="h-5 w-5" />
        </Button>
        <Avatar className="h-8 w-8">
          <AvatarFallback className="bg-red-500/20 text-red-300 text-xs">
            {currentUser.avatar_initials}
          </AvatarFallback>
        </Avatar>
      </div>
    </header>
  );
}

export function SystemAdminShell({ children }: { children?: ReactNode }) {
  return (
    <div className="flex min-h-screen w-full bg-slate-950 text-slate-200">
      <SystemSidebar />
      <div className="flex flex-1 flex-col min-w-0">
        <SystemTopbar />
        <main className="flex-1 p-4 md:p-6 lg:p-8">{children ?? <Outlet />}</main>
      </div>
    </div>
  );
}

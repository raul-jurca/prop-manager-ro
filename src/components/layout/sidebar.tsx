import { Link, useRouterState } from "@tanstack/react-router";
import { useRole } from "@/lib/auth-context";
import { ROLE_NAV, ROLES } from "@/lib/roles";
import { Building2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function Sidebar() {
  const { role } = useRole();
  const items = ROLE_NAV[role];
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <aside className="hidden md:flex w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
      <div className="h-16 flex items-center gap-2 px-5 border-b border-sidebar-border">
        <div className="h-8 w-8 rounded-md bg-primary flex items-center justify-center">
          <Building2 className="h-4 w-4 text-primary-foreground" />
        </div>
        <div>
          <div className="font-semibold text-sm leading-tight">StayManager</div>
          <div className="text-[11px] text-sidebar-foreground/60 leading-tight">
            Romania
          </div>
        </div>
      </div>

      <div className="px-3 py-4">
        <div className="px-2 pb-2 text-[11px] uppercase tracking-wider text-sidebar-foreground/50">
          {ROLES[role].label}
        </div>
        <nav className="space-y-1">
          {items.map((item) => {
            const active = pathname === item.to;
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to as string}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="mt-auto p-4 border-t border-sidebar-border text-[11px] text-sidebar-foreground/50">
        v0.1 · Mockup demo
      </div>
    </aside>
  );
}

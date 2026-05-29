import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useRole } from "@/lib/auth-context";
import { ROLE_NAV } from "@/lib/roles";
import { Building2, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { role } = useRole();
  const { t } = useTranslation();
  const items = ROLE_NAV[role];
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <>
      <div className="h-16 flex items-center gap-2 px-5 border-b border-sidebar-border">
        <div className="h-8 w-8 rounded-md bg-primary flex items-center justify-center">
          <Building2 className="h-4 w-4 text-primary-foreground" />
        </div>
        <div>
          <div className="font-semibold text-sm leading-tight">{t("app.brand")}</div>
          <div className="text-[11px] text-sidebar-foreground/60 leading-tight">
            {t("app.region")}
          </div>
        </div>
      </div>

      <div className="px-3 py-4 flex-1 overflow-y-auto">
        <div className="px-2 pb-2 text-[11px] uppercase tracking-wider text-sidebar-foreground/50">
          {t(`roles.${role}`)}
        </div>
        <nav className="space-y-1">
          {items.map((item) => {
            const active = pathname === item.to;
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to as string}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{t(item.labelKey, item.label)}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-sidebar-border text-[11px] text-sidebar-foreground/50">
        {t("app.version")}
      </div>
    </>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden md:flex w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
      <SidebarNav />
    </aside>
  );
}

export function MobileSidebarTrigger() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden -ml-2"
          aria-label="Deschide meniul"
        >
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="p-0 w-64 bg-sidebar text-sidebar-foreground border-sidebar-border flex flex-col"
      >
        <SidebarNav onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

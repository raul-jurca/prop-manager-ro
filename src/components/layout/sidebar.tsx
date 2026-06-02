import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useRole } from "@/lib/auth-context";
import { ROLE_NAV, type NavItem } from "@/lib/roles";
import { Building2, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { SidebarUserMenu } from "./sidebar-user-menu";

function NavBadge({ badge }: { badge: NonNullable<NavItem["badge"]> }) {
  const tone = badge.tone ?? "default";
  const cls = {
    default: "bg-sidebar-foreground/15 text-sidebar-foreground",
    warning: "bg-amber-500/20 text-amber-600 dark:text-amber-300",
    info: "bg-primary/20 text-primary",
  }[tone];
  return (
    <span
      className={cn(
        "ml-auto self-start mt-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums",
        cls,
      )}
    >
      {badge.value}
    </span>
  );
}

function NavRow({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const Icon = item.icon;
  const caption = item.captionKey ? t(item.captionKey, item.caption ?? "") : item.caption;
  return (
    <Link
      to={item.to as string}
      onClick={onNavigate}
      className={cn(
        "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-all duration-150",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm"
          : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      )}
    >
      {active && (
        <span
          aria-hidden
          className="absolute -left-3 top-1/2 -translate-y-1/2 h-7 w-[3px] rounded-r-full bg-primary"
        />
      )}
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-md transition-colors",
          active
            ? "bg-primary/15 text-primary ring-1 ring-primary/25"
            : "bg-sidebar-accent/40 text-sidebar-foreground/70 group-hover:bg-sidebar-accent group-hover:text-sidebar-accent-foreground",
        )}
      >
        <Icon className="h-5 w-5" />
      </span>
      <span className="flex-1 min-w-0 leading-tight">
        <span className={cn("block truncate text-sm", active ? "font-semibold" : "font-medium")}>
          {t(item.labelKey, item.label)}
        </span>
        {caption && (
          <span className="block truncate text-[11px] text-sidebar-foreground/55 mt-0.5">
            {caption}
          </span>
        )}
      </span>
      {item.badge && <NavBadge badge={item.badge} />}
    </Link>
  );
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { role } = useRole();
  const { t } = useTranslation();
  const items = ROLE_NAV[role];
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <>
      <div className="h-16 shrink-0 flex items-center gap-2 px-5 border-b border-sidebar-border">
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

      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4">
        <div
          className="px-2 pb-2 text-[11px] uppercase tracking-wider text-sidebar-foreground/50"
          suppressHydrationWarning
        >
          {t(`roles.${role}`)}
        </div>
        <nav className="space-y-1.5" suppressHydrationWarning>
          {items.map((item) => (
            <NavRow
              key={item.to}
              item={item}
              active={pathname === item.to}
              onNavigate={onNavigate}
            />
          ))}
        </nav>
      </div>

      <SidebarUserMenu onNavigate={onNavigate} />

      <div className="px-4 py-2 border-t border-sidebar-border text-[11px] text-sidebar-foreground/50 shrink-0">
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
        className="p-0 w-72 bg-sidebar text-sidebar-foreground border-sidebar-border flex flex-col"
      >
        <SidebarNav onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

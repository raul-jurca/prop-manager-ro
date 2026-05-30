import { createFileRoute, Link, Outlet, useRouterState, redirect } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Settings, Palette, Percent } from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/settings")({
  component: AdminSettingsLayout,
});

function AdminSettingsLayout() {
  const { t } = useTranslation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const items = [
    { to: "/admin/settings", label: t("admin.general"), icon: Settings, exact: true },
    { to: "/admin/settings/branding", label: t("admin.branding"), icon: Palette },
    { to: "/admin/settings/commissions", label: t("admin.commissions"), icon: Percent },
  ];

  return (
    <div className="flex flex-col md:flex-row gap-6 p-6">
      <aside className="md:w-60 shrink-0">
        <h2 className="px-3 pb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("admin.platformSettings")}
        </h2>
        <nav className="space-y-1">
          {items.map((it) => {
            const active = it.exact ? pathname === it.to : pathname.startsWith(it.to);
            const Icon = it.icon;
            return (
              <Link
                key={it.to}
                to={it.to}
                className={cn(
                  "flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-accent text-accent-foreground font-medium"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                {it.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="flex-1 min-w-0">
        <Outlet />
      </div>
    </div>
  );
}

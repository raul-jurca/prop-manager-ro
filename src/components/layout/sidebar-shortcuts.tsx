import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  CalendarDays,
  MessageSquare,
  Wallet,
  Building2,
  Camera,
  ListChecks,
  Send,
  Home,
  CheckCircle2,
  Globe2,
  Building,
  Bell,
  Users,
  Palette,
  ScrollText,
  type LucideIcon,
} from "lucide-react";
import { useRole } from "@/lib/auth-context";
import type { Role } from "@/lib/roles";
import { cn } from "@/lib/utils";

interface Shortcut {
  to: string;
  titleKey: string;
  titleFallback: string;
  captionKey: string;
  captionFallback: string;
  icon: LucideIcon;
}

const SHORTCUTS: Partial<Record<Role, Shortcut[]>> = {
  OWNER: [
    { to: "/owner/calendar", icon: CalendarDays, titleKey: "nav.calendar", titleFallback: "Calendar", captionKey: "shortcuts.owner.calendar", captionFallback: "Vezi rezervări" },
    { to: "/owner/messages", icon: MessageSquare, titleKey: "nav.messages", titleFallback: "Comunicare", captionKey: "shortcuts.owner.messages", captionFallback: "Mesaje noi" },
    { to: "/owner/reports", icon: Wallet, titleKey: "nav.reports", titleFallback: "Venituri", captionKey: "shortcuts.owner.reports", captionFallback: "Raport luna" },
    { to: "/owner/properties", icon: Building2, titleKey: "nav.myProperties", titleFallback: "Proprietăți", captionKey: "shortcuts.owner.properties", captionFallback: "Adaugă" },
  ],
  AGENT: [
    { to: "/fotografii", icon: Camera, titleKey: "nav.photos", titleFallback: "Fotografii", captionKey: "shortcuts.agent.photos", captionFallback: "Încarcă set" },
    { to: "/checklist", icon: ListChecks, titleKey: "nav.checklist", titleFallback: "Checklist", captionKey: "shortcuts.agent.checklist", captionFallback: "Finalizează" },
    { to: "/trimitere", icon: Send, titleKey: "nav.submitForApproval", titleFallback: "Trimitere", captionKey: "shortcuts.agent.submit", captionFallback: "Spre aprobare" },
    { to: "/anunturi", icon: Home, titleKey: "nav.listings", titleFallback: "Anunțuri", captionKey: "shortcuts.agent.listings", captionFallback: "Editează" },
  ],
  PUBLISHING_MANAGER: [
    { to: "/aprobari", icon: CheckCircle2, titleKey: "nav.approvals", titleFallback: "Aprobări", captionKey: "shortcuts.manager.approvals", captionFallback: "Cozi azi" },
    { to: "/publicate", icon: Globe2, titleKey: "nav.published", titleFallback: "Publicate", captionKey: "shortcuts.manager.published", captionFallback: "Status OTA" },
    { to: "/manager/ota", icon: Building, titleKey: "nav.otaManagement", titleFallback: "OTA", captionKey: "shortcuts.manager.ota", captionFallback: "Conectări" },
    { to: "/notifications", icon: Bell, titleKey: "nav.notifications", titleFallback: "Notificări", captionKey: "shortcuts.manager.alerts", captionFallback: "Alerte" },
  ],
  ORG_ADMIN: [
    { to: "/org/users", icon: Users, titleKey: "nav.users", titleFallback: "Utilizatori", captionKey: "shortcuts.orgAdmin.invite", captionFallback: "Invită membru" },
    { to: "/org/properties", icon: Building2, titleKey: "nav.properties", titleFallback: "Proprietăți", captionKey: "shortcuts.orgAdmin.properties", captionFallback: "Listă" },
    { to: "/org/details", icon: Palette, titleKey: "nav.myOrganization", titleFallback: "Organizație", captionKey: "shortcuts.orgAdmin.branding", captionFallback: "Branding" },
    { to: "/org/listings", icon: Home, titleKey: "nav.listings", titleFallback: "Anunțuri", captionKey: "shortcuts.orgAdmin.listings", captionFallback: "Toate" },
  ],
  DEVELOPER: [
    { to: "/loguri", icon: ScrollText, titleKey: "nav.systemLogs", titleFallback: "Loguri", captionKey: "shortcuts.dev.logs", captionFallback: "Ultimele erori" },
    { to: "/notifications", icon: Bell, titleKey: "nav.notifications", titleFallback: "Notificări", captionKey: "shortcuts.dev.alerts", captionFallback: "Alerte sistem" },
  ],
};

export function SidebarShortcuts({ onNavigate }: { onNavigate?: () => void }) {
  const { role } = useRole();
  const { t } = useTranslation();
  const items = SHORTCUTS[role];
  if (!items || items.length === 0) return null;

  return (
    <div className="px-3 pt-2 pb-3 border-t border-sidebar-border/60">
      <div className="px-1 pb-2 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/50">
        {t("nav.quickAccess", "Acces rapid")}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to + item.titleKey}
              to={item.to}
              onClick={onNavigate}
              className={cn(
                "group flex flex-col items-center justify-center gap-1.5",
                "rounded-lg border border-sidebar-border bg-sidebar-accent/30",
                "px-2 py-3 text-center",
                "hover:bg-sidebar-accent hover:border-primary/40 hover:-translate-y-0.5",
                "transition-all duration-150",
              )}
            >
              <div className="h-9 w-9 rounded-md bg-primary/10 ring-1 ring-primary/20 flex items-center justify-center group-hover:bg-primary/20 group-hover:ring-primary/40 transition-colors">
                <Icon className="h-5 w-5 text-primary" />
              </div>
              <div className="text-[12px] font-medium leading-tight text-sidebar-foreground">
                {t(item.titleKey, item.titleFallback)}
              </div>
              <div className="text-[10px] leading-tight text-sidebar-foreground/60 line-clamp-2">
                {t(item.captionKey, item.captionFallback)}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

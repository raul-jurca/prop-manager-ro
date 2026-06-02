import {
  Home,
  Building2,
  CalendarDays,
  Wallet,
  ListChecks,
  Camera,
  Send,
  CheckCircle2,
  Globe2,
  Users,
  Building,
  ScrollText,
  LayoutDashboard,
  MessageSquare,
  type LucideIcon,
} from "lucide-react";


export type Role =
  | "SYSTEM_ADMINISTRATOR"
  | "OWNER"
  | "AGENT"
  | "PUBLISHING_MANAGER"
  | "ORG_ADMIN"
  | "DEVELOPER";

export interface RoleMeta {
  label: string;
  shortLabel: string;
  description: string;
  initials: string;
  user: { name: string; email: string };
}

export const ROLES: Record<Role, RoleMeta> = {
  SYSTEM_ADMINISTRATOR: {
    label: "Administrator de Sistem",
    shortLabel: "Sys Admin",
    description: "Acces complet la infrastructura platformei",
    initials: "SA",
    user: { name: "System Admin", email: "sysadmin@platform.internal" },
  },
  OWNER: {
    label: "Proprietar",
    shortLabel: "Proprietar",
    description: "Gestionează proprietățile și veniturile",
    initials: "PR",
    user: { name: "Andrei Popescu", email: "andrei@proprietar.ro" },
  },
  AGENT: {
    label: "Agent",
    shortLabel: "Agent",
    description: "Pregătește anunțurile pentru publicare",
    initials: "AG",
    user: { name: "Maria Ionescu", email: "maria@agent.ro" },
  },
  PUBLISHING_MANAGER: {
    label: "Manager Publicare",
    shortLabel: "Manager",
    description: "Aprobă și publică pe platformele OTA",
    initials: "MP",
    user: { name: "Cristian Dumitru", email: "cristian@publicare.ro" },
  },
  ORG_ADMIN: {
    label: "Administrator Organizație",
    shortLabel: "Org Admin",
    description: "Administrează propria organizație, utilizatorii și proprietățile ei",
    initials: "OA",
    user: { name: "Elena Vasile", email: "elena@admin.ro" },
  },
  DEVELOPER: {
    label: "Developer",
    shortLabel: "Dev",
    description: "Acces la jurnale și diagnostice",
    initials: "DV",
    user: { name: "Radu Marin", email: "radu@dev.ro" },
  },
};

export interface NavItem {
  to: string;
  /** Fallback label (Romanian). Use `labelKey` with t() for translation. */
  label: string;
  /** i18n key, e.g. "nav.dashboard". */
  labelKey: string;
  icon: LucideIcon;
  badge?: { value: string | number; tone?: "default" | "warning" | "info" };
}

export const ROLE_NAV: Record<Role, NavItem[]> = {
  SYSTEM_ADMINISTRATOR: [
    // System administrator uses a dedicated /system shell — no items here.
  ],
  OWNER: [
    { to: "/", label: "Panou principal", labelKey: "nav.dashboard", icon: LayoutDashboard },
    { to: "/owner/properties", label: "Proprietățile mele", labelKey: "nav.myProperties", icon: Building2 },
    { to: "/owner/calendar", label: "Calendar", labelKey: "nav.calendar", icon: CalendarDays },
    { to: "/owner/reports", label: "Venituri", labelKey: "nav.reports", icon: Wallet },
    { to: "/owner/messages", label: "Comunicare", labelKey: "nav.messages", icon: MessageSquare, badge: { value: 3, tone: "info" } },
  ],

  AGENT: [
    { to: "/", label: "Panou principal", labelKey: "nav.dashboard", icon: LayoutDashboard },
    { to: "/agent/properties", label: "Proprietăți", labelKey: "nav.properties", icon: Building2 },
    { to: "/anunturi", label: "Anunțuri", labelKey: "nav.listings", icon: Home },
    { to: "/fotografii", label: "Fotografii", labelKey: "nav.photos", icon: Camera },
    { to: "/checklist", label: "Checklist", labelKey: "nav.checklist", icon: ListChecks },
    { to: "/trimitere", label: "Trimite spre aprobare", labelKey: "nav.submitForApproval", icon: Send, badge: { value: 2, tone: "warning" } },
  ],
  PUBLISHING_MANAGER: [
    { to: "/", label: "Panou principal", labelKey: "nav.dashboard", icon: LayoutDashboard },
    { to: "/aprobari", label: "Aprobări", labelKey: "nav.approvals", icon: CheckCircle2, badge: { value: 8, tone: "warning" } },
    { to: "/publicate", label: "Publicate", labelKey: "nav.published", icon: Globe2 },
    { to: "/manager/ota", label: "Platforme OTA", labelKey: "nav.otaManagement", icon: Building },
  ],
  ORG_ADMIN: [
    { to: "/", label: "Panou principal", labelKey: "nav.dashboard", icon: LayoutDashboard },
    { to: "/org/details", label: "Organizația mea", labelKey: "nav.myOrganization", icon: Building },
    { to: "/org/users", label: "Utilizatori", labelKey: "nav.users", icon: Users },
    { to: "/org/properties", label: "Proprietăți", labelKey: "nav.properties", icon: Building2 },
    { to: "/org/listings", label: "Anunțuri", labelKey: "nav.listings", icon: Home },
  ],
  DEVELOPER: [
    { to: "/", label: "Panou principal", labelKey: "nav.dashboard", icon: LayoutDashboard },
    { to: "/loguri", label: "Loguri sistem", labelKey: "nav.systemLogs", icon: ScrollText },
  ],
};

export const ROLE_ORDER: Role[] = [
  "SYSTEM_ADMINISTRATOR",
  "ORG_ADMIN",
  "PUBLISHING_MANAGER",
  "AGENT",
  "OWNER",
  "DEVELOPER",
];

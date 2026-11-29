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
  "SYSTEM_ADMINISTRATOR" | "OWNER" | "AGENT" | "PUBLISHING_MANAGER" | "ORG_ADMIN" | "DEVELOPER";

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
  /** A badge computed at runtime by the sidebar (`LIVE_BADGES`); takes precedence over `badge`. */
  liveBadge?: "unreadMessages";
  /** Optional short caption rendered under the label. */
  caption?: string;
  captionKey?: string;
}

export const ROLE_NAV: Record<Role, NavItem[]> = {
  SYSTEM_ADMINISTRATOR: [
    // System administrator uses a dedicated /system shell — no items here.
  ],
  OWNER: [
    {
      to: "/",
      label: "Panou principal",
      labelKey: "nav.dashboard",
      icon: LayoutDashboard,
      caption: "Vedere generală",
      captionKey: "navCaption.owner.dashboard",
    },
    {
      to: "/owner/properties",
      label: "Proprietățile mele",
      labelKey: "nav.myProperties",
      icon: Building2,
      caption: "Listă completă",
      captionKey: "navCaption.owner.properties",
    },
    {
      to: "/owner/calendar",
      label: "Calendar",
      labelKey: "nav.calendar",
      icon: CalendarDays,
      caption: "Rezervări & blocuri",
      captionKey: "navCaption.owner.calendar",
    },
    {
      to: "/owner/reports",
      label: "Venituri",
      labelKey: "nav.reports",
      icon: Wallet,
      caption: "Rapoarte financiare",
      captionKey: "navCaption.owner.reports",
    },
    {
      to: "/owner/messages",
      label: "Comunicare",
      labelKey: "nav.messages",
      icon: MessageSquare,
      liveBadge: "unreadMessages",
      caption: "Conversații recente",
      captionKey: "navCaption.owner.messages",
    },
  ],

  AGENT: [
    {
      to: "/",
      label: "Panou principal",
      labelKey: "nav.dashboard",
      icon: LayoutDashboard,
      caption: "Vedere generală",
      captionKey: "navCaption.agent.dashboard",
    },
    {
      to: "/agent/properties",
      label: "Proprietăți",
      labelKey: "nav.properties",
      icon: Building2,
      caption: "Alocate ție",
      captionKey: "navCaption.agent.properties",
    },
    {
      to: "/anunturi",
      label: "Anunțuri",
      labelKey: "nav.listings",
      icon: Home,
      caption: "În lucru",
      captionKey: "navCaption.agent.listings",
    },
    {
      to: "/fotografii",
      label: "Fotografii",
      labelKey: "nav.photos",
      icon: Camera,
      caption: "Bibliotecă media",
      captionKey: "navCaption.agent.photos",
    },
    {
      to: "/checklist",
      label: "Checklist",
      labelKey: "nav.checklist",
      icon: ListChecks,
      caption: "Pași rămași",
      captionKey: "navCaption.agent.checklist",
    },
    {
      to: "/trimitere",
      label: "Trimite spre aprobare",
      labelKey: "nav.submitForApproval",
      icon: Send,
      badge: { value: 2, tone: "warning" },
      caption: "Trimise managerului",
      captionKey: "navCaption.agent.submit",
    },
  ],
  PUBLISHING_MANAGER: [
    {
      to: "/",
      label: "Panou principal",
      labelKey: "nav.dashboard",
      icon: LayoutDashboard,
      caption: "Vedere generală",
      captionKey: "navCaption.manager.dashboard",
    },
    {
      to: "/aprobari",
      label: "Aprobări",
      labelKey: "nav.approvals",
      icon: CheckCircle2,
      badge: { value: 8, tone: "warning" },
      caption: "Cozi de revizuit",
      captionKey: "navCaption.manager.approvals",
    },
    {
      to: "/publicate",
      label: "Publicate",
      labelKey: "nav.published",
      icon: Globe2,
      caption: "Live pe OTA",
      captionKey: "navCaption.manager.published",
    },
    {
      to: "/manager/ota",
      label: "Platforme OTA",
      labelKey: "nav.otaManagement",
      icon: Building,
      caption: "Conexiuni canale",
      captionKey: "navCaption.manager.ota",
    },
  ],
  ORG_ADMIN: [
    {
      to: "/",
      label: "Panou principal",
      labelKey: "nav.dashboard",
      icon: LayoutDashboard,
      caption: "Vedere generală",
      captionKey: "navCaption.orgAdmin.dashboard",
    },
    {
      to: "/org/details",
      label: "Organizația mea",
      labelKey: "nav.myOrganization",
      icon: Building,
      caption: "Detalii & branding",
      captionKey: "navCaption.orgAdmin.org",
    },
    {
      to: "/org/users",
      label: "Utilizatori",
      labelKey: "nav.users",
      icon: Users,
      caption: "Membri & roluri",
      captionKey: "navCaption.orgAdmin.users",
    },
    {
      to: "/org/properties",
      label: "Proprietăți",
      labelKey: "nav.properties",
      icon: Building2,
      caption: "Toate adresele",
      captionKey: "navCaption.orgAdmin.properties",
    },
    {
      to: "/org/listings",
      label: "Anunțuri",
      labelKey: "nav.listings",
      icon: Home,
      caption: "Status portofoliu",
      captionKey: "navCaption.orgAdmin.listings",
    },
  ],
  DEVELOPER: [
    {
      to: "/",
      label: "Panou principal",
      labelKey: "nav.dashboard",
      icon: LayoutDashboard,
      caption: "Vedere generală",
      captionKey: "navCaption.dev.dashboard",
    },
    {
      to: "/loguri",
      label: "Loguri sistem",
      labelKey: "nav.systemLogs",
      icon: ScrollText,
      caption: "Diagnostice & erori",
      captionKey: "navCaption.dev.logs",
    },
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

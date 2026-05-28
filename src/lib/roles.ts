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
  | "OWNER"
  | "AGENT"
  | "PUBLISHING_MANAGER"
  | "SUPER_USER"
  | "DEVELOPER";

export interface RoleMeta {
  label: string;
  shortLabel: string;
  description: string;
  initials: string;
  user: { name: string; email: string };
}

export const ROLES: Record<Role, RoleMeta> = {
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
  SUPER_USER: {
    label: "Super Utilizator",
    shortLabel: "Admin",
    description: "Administrare platformă și organizații",
    initials: "SU",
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
  label: string;
  icon: LucideIcon;
}

export const ROLE_NAV: Record<Role, NavItem[]> = {
  OWNER: [
    { to: "/", label: "Panou principal", icon: LayoutDashboard },
    { to: "/owner/properties", label: "Proprietățile mele", icon: Building2 },
    { to: "/owner/calendar", label: "Calendar", icon: CalendarDays },
    { to: "/owner/reports", label: "Venituri", icon: Wallet },
    { to: "/owner/messages", label: "Comunicare", icon: MessageSquare },
  ],

  AGENT: [
    { to: "/", label: "Panou principal", icon: LayoutDashboard },
    { to: "/agent/properties", label: "Proprietăți", icon: Building2 },
    { to: "/anunturi", label: "Anunțuri", icon: Home },
    { to: "/fotografii", label: "Fotografii", icon: Camera },
    { to: "/checklist", label: "Checklist", icon: ListChecks },
    { to: "/trimitere", label: "Trimite spre aprobare", icon: Send },
  ],
  PUBLISHING_MANAGER: [
    { to: "/", label: "Panou principal", icon: LayoutDashboard },
    { to: "/aprobari", label: "Aprobări", icon: CheckCircle2 },
    { to: "/publicate", label: "Publicate", icon: Globe2 },
    { to: "/manager/ota", label: "Platforme OTA", icon: Building },
  ],
  SUPER_USER: [
    { to: "/", label: "Panou principal", icon: LayoutDashboard },
    { to: "/admin/organizations", label: "Organizații", icon: Building },
    { to: "/utilizatori", label: "Utilizatori", icon: Users },
    { to: "/admin/audit-log", label: "Audit Log", icon: ScrollText },
    { to: "/setari", label: "Setări platformă", icon: ListChecks },
  ],
  DEVELOPER: [
    { to: "/", label: "Panou principal", icon: LayoutDashboard },
    { to: "/loguri", label: "Loguri sistem", icon: ScrollText },
  ],
};

export const ROLE_ORDER: Role[] = [
  "OWNER",
  "AGENT",
  "PUBLISHING_MANAGER",
  "SUPER_USER",
  "DEVELOPER",
];

// Demo audit log (mock mode): the former `/admin/audit-log` rows mapped to API action strings.
import type { Role } from "@/lib/roles";
import type { AuditLogEntry } from "@/types/audit.types";

// The demo ORG_ADMIN's organization (auth `org-1` ↔ system `sysorg-1`), so /admin/audit-log stays own-org.
const MOCK_ORG = { id: "sysorg-1", name: "Vila Oana SRL" };

interface Seed {
  at: string; // local time, as in the original page
  user: string | null; // null = system row
  role?: Role;
  action: string;
  entity: string;
  resource: string;
  summary: string;
  details: Record<string, string>;
}

const SEEDS: Seed[] = [
  {
    at: "2025-05-15T14:32:00",
    user: "Ion Popescu",
    role: "AGENT",
    action: "listing.transition",
    entity: "Listing",
    resource: "Listing #L-204 — Vila Oana",
    summary: "Agent Ion Popescu a trimis listing-ul spre aprobare",
    details: { listing: "Vila Oana", checklist: "100%", note: "Toate documentele atașate" },
  },
  {
    at: "2025-05-15T13:18:00",
    user: "Maria Ionescu",
    role: "PUBLISHING_MANAGER",
    action: "listing.approve",
    entity: "Listing",
    resource: "Listing #L-204 — Vila Oana",
    summary: "Manager Maria Ionescu a aprobat listing-ul Vila Oana",
    details: { listing: "Vila Oana", agent: "Ion Popescu" },
  },
  {
    at: "2025-05-15T11:42:00",
    user: "Dan Georgescu",
    role: "OWNER",
    action: "property.create",
    entity: "Property",
    resource: "Apartament Floreasca",
    summary: "Owner Dan Georgescu a adăugat proprietatea Apartament Floreasca",
    details: { adresă: "Str. Borșa 12, București", tip: "Apartament", camere: "2" },
  },
  {
    at: "2025-05-15T10:05:00",
    user: "Cristian Dumitru",
    role: "PUBLISHING_MANAGER",
    action: "listing.publish",
    entity: "Listing",
    resource: "Listing #L-198 — Studio Herăstrău",
    summary: "Manager Cristian Dumitru a publicat listing-ul pe Booking și Airbnb",
    details: { canale: "Booking, Airbnb", preț: "320 RON/noapte" },
  },
  {
    at: "2025-05-15T09:14:00",
    user: "Maria Ionescu",
    role: "PUBLISHING_MANAGER",
    action: "listing.return",
    entity: "Listing",
    resource: "Listing #L-201 — Casă Sibiu",
    summary: "Manager Maria Ionescu a returnat listing-ul la agent",
    details: { motiv: "Lipsesc fotografii pentru bucătărie", listing: "Casă Sibiu" },
  },
  {
    at: "2025-05-14T19:22:00",
    user: "Elena Vasile",
    role: "ORG_ADMIN",
    action: "user.role-change",
    entity: "User",
    resource: "Radu Marin",
    summary: "Super User Elena Vasile a schimbat rolul lui Radu Marin în DEVELOPER",
    details: { de_la: "AGENT", la: "DEVELOPER" },
  },
  {
    at: "2025-05-14T17:50:00",
    user: null,
    action: "ota.sync_error",
    entity: "OtaSync",
    resource: "Booking.com",
    summary: "Eroare de sincronizare cu Booking.com pentru Listing #L-187",
    details: {
      cod: "BKG-503",
      mesaj: "Service temporarily unavailable",
      retry: "automat în 10 min",
    },
  },
  {
    at: "2025-05-14T16:11:00",
    user: "Ana Marin",
    role: "AGENT",
    action: "listing.transition",
    entity: "Listing",
    resource: "Listing #L-205 — Apartament Centrul Vechi",
    summary: "Agent Ana Marin a trimis listing-ul spre aprobare",
    details: { listing: "Apartament Centrul Vechi", checklist: "98%" },
  },
  {
    at: "2025-05-14T14:00:00",
    user: "Elena Vasile",
    role: "ORG_ADMIN",
    action: "user.toggle-status",
    entity: "User",
    resource: "Diana Toma",
    summary: "Super User Elena Vasile a activat contul Dianei Toma",
    details: { rol: "PUBLISHING_MANAGER", organizație: "Vila Oana SRL" },
  },
  {
    at: "2025-05-14T11:32:00",
    user: "Mihai Georgescu",
    role: "OWNER",
    action: "property.create",
    entity: "Property",
    resource: "Vila Snagov",
    summary: "Owner Mihai Georgescu a adăugat proprietatea Vila Snagov",
    details: { adresă: "Lacul Snagov nr. 8", tip: "Vilă", oaspeți: "10" },
  },
  {
    at: "2025-05-14T09:45:00",
    user: "Cristian Dumitru",
    role: "PUBLISHING_MANAGER",
    action: "listing.approve",
    entity: "Listing",
    resource: "Listing #L-199 — Studio Herăstrău",
    summary: "Manager Cristian Dumitru a aprobat listing-ul Studio Herăstrău",
    details: { listing: "Studio Herăstrău", agent: "Maria Ionescu" },
  },
  {
    at: "2025-05-13T18:20:00",
    user: "Ion Popescu",
    role: "AGENT",
    action: "auth.login",
    entity: "Session",
    resource: "Dashboard Agent",
    summary: "Agent Ion Popescu s-a autentificat în platformă",
    details: { ip: "82.76.123.45", browser: "Chrome 138 / macOS" },
  },
  {
    at: "2025-05-13T16:08:00",
    user: "Elena Vasile",
    role: "ORG_ADMIN",
    action: "user.toggle-status",
    entity: "User",
    resource: "Radu Marin",
    summary: "Super User Elena Vasile a dezactivat contul lui Radu Marin",
    details: { motiv: "Inactiv > 30 zile" },
  },
  {
    at: "2025-05-13T13:45:00",
    user: "Maria Ionescu",
    role: "PUBLISHING_MANAGER",
    action: "listing.publish",
    entity: "Listing",
    resource: "Listing #L-200 — Vila Oana sezon iarnă",
    summary: "Manager Maria Ionescu a publicat pachetul de iarnă pentru Vila Oana",
    details: { canale: "Booking", preț: "480 RON/noapte" },
  },
  {
    at: "2025-05-13T11:00:00",
    user: "Andrei Popescu",
    role: "OWNER",
    action: "property.create",
    entity: "Property",
    resource: "Cabană Predeal",
    summary: "Owner Andrei Popescu a adăugat proprietatea Cabană Predeal",
    details: { adresă: "Str. Brad 22, Predeal", tip: "Vilă", camere: "5" },
  },
  {
    at: "2025-05-13T09:18:00",
    user: "Ana Marin",
    role: "AGENT",
    action: "listing.return",
    entity: "Listing",
    resource: "Listing #L-188 — Apartament Pipera",
    summary: "Listing-ul Apartament Pipera a fost returnat agentului Ana Marin",
    details: { motiv: "Descrierea necesită minim 200 caractere" },
  },
  {
    at: "2025-05-12T17:55:00",
    user: null,
    action: "ota.sync_error",
    entity: "OtaSync",
    resource: "Airbnb",
    summary: "Sincronizare eșuată cu Airbnb pentru calendarul Vila Oana",
    details: { cod: "ABNB-401", mesaj: "Token expirat", acțiune: "necesită reconectare" },
  },
  {
    at: "2025-05-12T15:30:00",
    user: "Cristian Dumitru",
    role: "PUBLISHING_MANAGER",
    action: "listing.approve",
    entity: "Listing",
    resource: "Listing #L-197 — Casă tradițională Sibiu",
    summary: "Manager Cristian Dumitru a aprobat listing-ul Casă Sibiu",
    details: { listing: "Casă tradițională Sibiu", agent: "Ana Marin" },
  },
  {
    at: "2025-05-12T12:14:00",
    user: "Maria Ionescu",
    role: "AGENT",
    action: "listing.transition",
    entity: "Listing",
    resource: "Listing #L-203 — Studio Cluj",
    summary: "Agent Maria Ionescu a trimis listing-ul Studio Cluj spre aprobare",
    details: { listing: "Studio Cluj", checklist: "100%" },
  },
  {
    at: "2025-05-12T08:42:00",
    user: "Elena Vasile",
    role: "ORG_ADMIN",
    action: "auth.login",
    entity: "Session",
    resource: "Panou Admin",
    summary: "Super User Elena Vasile s-a autentificat în panoul de admin",
    details: { ip: "188.27.55.12", browser: "Firefox 142 / Linux" },
  },
];

function slug(name: string): string {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, ".");
}

/** The 20 demo rows, newest first (stable ids `log-1` … `log-20`). */
export function buildMockAuditLog(): AuditLogEntry[] {
  return SEEDS.map((s, i) => {
    const createdAt = new Date(s.at).toISOString();
    const actor =
      s.user && s.role
        ? {
            id: `mock-${slug(s.user)}`,
            name: s.user,
            email: `${slug(s.user)}@demo.ro`,
            role: s.role,
          }
        : null;
    return {
      id: `log-${i + 1}`,
      organization_id: MOCK_ORG.id,
      actor_id: actor?.id ?? null,
      action: s.action,
      entity: s.entity,
      entityId: null,
      before: null,
      after: s.details,
      ipAddress: null,
      userAgent: null,
      created_at: createdAt,
      updated_at: createdAt,
      actor,
      organization: MOCK_ORG,
      summary: s.summary,
      entityLabel: s.resource,
    };
  });
}

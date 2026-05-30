/**
 * Extract the tenant slug from the current hostname.
 *
 * Examples:
 *   vila-oana.localhost            -> "vila-oana"
 *   sunset.localhost:8080          -> "sunset"
 *   vila-oana.lovable.app          -> "vila-oana"
 *   app.lovable.app                -> null   (reserved)
 *   localhost / 127.0.0.1 / IP     -> null
 *   id-preview--xxx.lovable.app    -> null   (Lovable preview host)
 */
const RESERVED = new Set([
  "www",
  "app",
  "api",
  "admin",
  "preview",
  "id-preview",
  "staging",
  "dev",
]);

const KNOWN_ROOT_SUFFIXES = [
  ".localhost",
  ".lovable.app",
  ".lovable.dev",
];

export function getTenantSlugFromHost(host?: string): string | null {
  if (typeof window === "undefined" && !host) return null;
  const raw = (host ?? window.location.hostname).toLowerCase();

  // strip port
  const hostname = raw.split(":")[0];

  // bare hosts have no tenant
  if (hostname === "localhost" || hostname === "127.0.0.1") return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return null;

  // Lovable preview hosts contain "--" — never treat as tenant
  if (hostname.includes("--")) return null;

  for (const suffix of KNOWN_ROOT_SUFFIXES) {
    if (hostname.endsWith(suffix)) {
      const left = hostname.slice(0, -suffix.length);
      if (!left || left.includes(".")) return null; // need exactly one label
      if (RESERVED.has(left)) return null;
      return left;
    }
  }

  // Generic fallback: first label of a multi-label domain
  const parts = hostname.split(".");
  if (parts.length < 3) return null;
  const slug = parts[0];
  if (RESERVED.has(slug)) return null;
  return slug;
}

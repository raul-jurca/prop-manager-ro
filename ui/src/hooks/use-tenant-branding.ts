import { useEffect, useMemo, useState } from "react";
import {
  MOCK_BRANDING,
  BRANDING_BY_SLUG,
  DEFAULT_BRANDING,
  BRANDING_UPDATE_EVENT,
} from "@/data/mock-branding";
import { useAuth } from "@/lib/auth-context";
import { getTenantSlugFromHost } from "@/lib/tenant-host";
import type { TenantBranding } from "@/types/tenant-branding.types";

const DEMO_KEY = "demo-org-id";
const EVENT = "demo-org-id-change";

export function setDemoOrgId(orgId: string | null) {
  if (typeof window === "undefined") return;
  if (orgId) localStorage.setItem(DEMO_KEY, orgId);
  else localStorage.removeItem(DEMO_KEY);
  window.dispatchEvent(new Event(EVENT));
}

export function getDemoOrgId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(DEMO_KEY);
}

/**
 * Resolution priority (highest first):
 *   1. Hostname subdomain (e.g. vila-oana.localhost)
 *   2. Logged-in user's organization_id
 *   3. Demo override in localStorage
 *   4. Default platform branding
 */
export function useTenantBranding(): TenantBranding {
  const { currentUser } = useAuth();
  const [demoOrgId, setDemoOrgIdState] = useState<string | null>(() =>
    getDemoOrgId(),
  );
  const [hostSlug, setHostSlug] = useState<string | null>(() =>
    getTenantSlugFromHost(),
  );

  const [, forceRerender] = useState(0);

  useEffect(() => {
    const sync = () => {
      setDemoOrgIdState(getDemoOrgId());
      setHostSlug(getTenantSlugFromHost());
    };
    const refresh = () => forceRerender((n) => n + 1);
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    window.addEventListener(BRANDING_UPDATE_EVENT, refresh);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener(BRANDING_UPDATE_EVENT, refresh);
    };
  }, []);

  return useMemo(() => {
    if (hostSlug && BRANDING_BY_SLUG[hostSlug]) {
      return BRANDING_BY_SLUG[hostSlug];
    }
    const orgId = currentUser?.organization_id ?? demoOrgId ?? "default";
    return MOCK_BRANDING[orgId] ?? DEFAULT_BRANDING;
  }, [currentUser, demoOrgId, hostSlug]);
}

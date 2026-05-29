import { useEffect, useMemo, useState } from "react";
import { MOCK_BRANDING, DEFAULT_BRANDING } from "@/data/mock-branding";
import { useAuth } from "@/lib/auth-context";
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

export function useTenantBranding(): TenantBranding {
  const { currentUser } = useAuth();
  const [demoOrgId, setDemoOrgIdState] = useState<string | null>(() =>
    getDemoOrgId(),
  );

  useEffect(() => {
    const sync = () => setDemoOrgIdState(getDemoOrgId());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return useMemo(() => {
    const orgId =
      currentUser?.organization_id ?? demoOrgId ?? "default";
    return MOCK_BRANDING[orgId] ?? DEFAULT_BRANDING;
  }, [currentUser, demoOrgId]);
}

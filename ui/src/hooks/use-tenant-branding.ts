import { useEffect, useState } from "react";
import { useAuthSession } from "@/lib/auth-context";
import { DEMO_ORG_EVENT, getDemoOrgId } from "@/lib/demo-org";
import { getTenantSlugFromHost } from "@/lib/tenant-host";
import { DEFAULT_BRANDING, resolveBrandingSource } from "@/lib/tenant-branding";
import { USE_MOCKS } from "@/lib/use-mocks";
import { useBranding, useBrandingBySlug } from "@/hooks/queries/use-branding";
import type { TenantBranding } from "@/types/tenant-branding.types";

/**
 * The branding of the current tenant (login / reset-password screens). Source
 * priority: host subdomain → signed-in user's org → demo org (mock only) →
 * default — see `resolveBrandingSource`. Saves refresh it through the
 * `["branding"]` query invalidation; until a query has data the default
 * branding is shown, so the screen never blanks.
 */
export function useTenantBranding(): TenantBranding {
  const { currentUser } = useAuthSession();
  const [hostSlug] = useState<string | null>(() => getTenantSlugFromHost());
  const [demoOrgId, setDemoOrgIdState] = useState<string | null>(() =>
    USE_MOCKS ? getDemoOrgId() : null,
  );

  useEffect(() => {
    if (!USE_MOCKS) return;
    const sync = () => setDemoOrgIdState(getDemoOrgId());
    window.addEventListener(DEMO_ORG_EVENT, sync);
    return () => window.removeEventListener(DEMO_ORG_EVENT, sync);
  }, []);

  const source = resolveBrandingSource({
    hostSlug,
    orgId: currentUser?.organization_id,
    demoOrgId,
    useMocks: USE_MOCKS,
  });
  const bySlug = useBrandingBySlug(source.kind === "slug" ? source.key : null);
  const byOrg = useBranding(source.kind === "org" ? source.key : "");

  if (source.kind === "slug") return bySlug.data ?? DEFAULT_BRANDING;
  if (source.kind === "org") return byOrg.data ?? DEFAULT_BRANDING;
  return DEFAULT_BRANDING;
}

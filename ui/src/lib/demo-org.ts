/** Demo-panel branding org override (mock mode only). */
export const DEMO_ORG_KEY = "demo-org-id";
export const DEMO_ORG_EVENT = "demo-org-id-change";

export function setDemoOrgId(orgId: string | null): void {
  if (typeof window === "undefined") return;
  if (orgId) localStorage.setItem(DEMO_ORG_KEY, orgId);
  else localStorage.removeItem(DEMO_ORG_KEY);
  window.dispatchEvent(new Event(DEMO_ORG_EVENT));
}

export function getDemoOrgId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(DEMO_ORG_KEY);
}

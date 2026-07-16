import { AsyncLocalStorage } from "async_hooks";

export interface TenantStore {
  organizationId: string | null;
  isSysAdmin: boolean;
  bypass: boolean;
}

export const tenantStorage = new AsyncLocalStorage<TenantStore>();

export function getTenantStore(): TenantStore | undefined {
  return tenantStorage.getStore();
}

export function runWithTenant<T>(store: TenantStore, fn: () => T): T {
  return tenantStorage.run(store, fn);
}

export function runWithBypass<T>(fn: () => T): T {
  const current = tenantStorage.getStore();
  return tenantStorage.run(
    { organizationId: current?.organizationId ?? null, isSysAdmin: true, bypass: true },
    fn,
  );
}

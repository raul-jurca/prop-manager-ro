import { type ReactNode } from "react";
import { useTenantBranding } from "@/hooks/use-tenant-branding";
import { LogoBrand } from "@/components/shared/logo-brand";

export function AuthLayout({ children }: { children: ReactNode }) {
  const branding = useTenantBranding();

  return (
    <div className="flex min-h-screen w-full bg-background">
      <div className="relative hidden md:block md:w-2/5 overflow-hidden">
        <img
          src={branding.loginImageUrl}
          alt={branding.loginImageAlt}
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
        <p className="absolute bottom-8 left-8 right-8 italic text-white text-lg leading-snug drop-shadow">
          “{branding.tagline}”
        </p>
      </div>

      <div className="flex w-full md:w-3/5 flex-col items-center justify-center bg-white dark:bg-gray-950 px-6 py-10 md:px-16 lg:px-24">
        <div className="w-full max-w-md">{children}</div>
        <p className="mt-8 text-center text-xs text-gray-400">
          © 2026 {branding.organizationName}. All rights reserved.
        </p>
      </div>
    </div>
  );
}

export function AuthLogo() {
  const branding = useTenantBranding();
  return (
    <div className="mb-10 flex flex-col items-center">
      <LogoBrand branding={branding} size="lg" showName />
    </div>
  );
}


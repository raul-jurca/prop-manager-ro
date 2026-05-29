import { type ReactNode } from "react";

const HERO_IMAGE =
  "https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=1200&q=80";
const TAGLINE = "Your properties, managed with excellence.";
const TENANT_NAME = "StayManager";

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen w-full bg-background">
      {/* Left image column */}
      <div className="relative hidden md:block md:w-2/5 overflow-hidden">
        <img
          src={HERO_IMAGE}
          alt=""
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
        <p className="absolute bottom-8 left-8 right-8 italic text-white text-lg leading-snug drop-shadow">
          “{TAGLINE}”
        </p>
      </div>

      {/* Right content column */}
      <div className="flex w-full md:w-3/5 flex-col items-center justify-center bg-white dark:bg-gray-950 px-6 py-10 md:px-16 lg:px-24">
        <div className="w-full max-w-md">{children}</div>
        <p className="mt-8 text-center text-xs text-gray-400">
          © 2026 {TENANT_NAME}. All rights reserved.
        </p>
      </div>
    </div>
  );
}

export function AuthLogo() {
  return (
    <div className="mb-10 flex flex-col items-center">
      <div className="text-2xl font-bold text-indigo-600 dark:text-indigo-400">
        {TENANT_NAME}
      </div>
      <div className="mt-1 text-sm text-gray-500">Property Management</div>
    </div>
  );
}

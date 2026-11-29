import { Outlet, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { LoadingProvider, useLoading } from "@/lib/loading-context";
import { ThemeProvider } from "@/lib/theme-context";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";
import { DashboardSkeleton, ListingEditorSkeleton, ChatSkeleton } from "@/components/ui/skeletons";
import { DemoConfigPanel } from "@/components/shared/demo-config-panel";
import { SessionTerminatedOverlay } from "@/components/auth/session-terminated-overlay";
import { AuthGate } from "@/components/auth/auth-gate";
import { RealtimeProvider } from "@/components/realtime/realtime-provider";

const AUTH_ROUTES = ["/login", "/reset-password", "/unauthorized"];
const BARE_PREFIXES = ["/system"];

function ImpersonationBanner() {
  const { impersonatedOrg, stopImpersonation } = useAuth();
  const { t } = useTranslation();
  if (!impersonatedOrg) return null;
  return (
    <div className="bg-yellow-300 text-yellow-950 border-b border-yellow-500 px-4 py-2 flex items-center justify-between gap-3 text-sm font-medium">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4" />
        <span>{t("admin.impersonateActive", { org: impersonatedOrg.name })}</span>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="h-7 bg-yellow-100 dark:bg-yellow-900/40 border-yellow-600 text-yellow-950 hover:bg-yellow-200"
        onClick={stopImpersonation}
      >
        {t("admin.exitImpersonation")}
      </Button>
    </div>
  );
}

/** Picks the right skeleton based on the current path. */
function RouteSkeleton({ pathname }: { pathname: string }) {
  if (/\/listings\/[^/]+\/edit/.test(pathname)) return <ListingEditorSkeleton />;
  if (/(messages|inbox)/.test(pathname)) return <ChatSkeleton />;
  return <DashboardSkeleton />;
}

// Routes that render their own skeleton — skip the shell-level skeleton.
const ROUTES_WITH_OWN_SKELETON = [
  /^\/owner\/properties\/?$/,
  /^\/owner\/calendar\/?$/,
  /^\/owner\/reports\/?$/,
  /^\/owner\/messages\/?$/,
  /^\/org\/details\/?$/,
  /^\/org\/users\/?$/,
  /^\/org\/properties\/?$/,
];

function MainContent() {
  const { isPageLoading, pathname } = useLoading();
  const hasOwnSkeleton = ROUTES_WITH_OWN_SKELETON.some((r) => r.test(pathname));
  return (
    <main className="flex-1 p-4 md:p-6 lg:p-8">
      {isPageLoading && !hasOwnSkeleton ? (
        <div key={`skel-${pathname}`} className="animate-in fade-in duration-150">
          <RouteSkeleton pathname={pathname} />
        </div>
      ) : (
        <div key={`page-${pathname}`} className="animate-in fade-in duration-150">
          <Outlet />
        </div>
      )}
    </main>
  );
}

function ShellSwitch() {
  // Use the path of the matches <Outlet /> renders, not `location`: during a navigation
  // `location` already points at the target while the outlet still renders the previous
  // route, so a guarded page could render outside <AuthGate> (e.g. "/" while leaving for "/login").
  const pathname = useRouterState({
    select: (s) => s.matches[s.matches.length - 1]?.pathname ?? s.location.pathname,
  });
  const isAuthRoute = AUTH_ROUTES.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const isBareRoute = BARE_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));

  if (isAuthRoute || isBareRoute) {
    const bare = (
      <div className="min-h-screen w-full bg-background text-foreground transition-colors duration-300">
        <Outlet />
      </div>
    );
    return isAuthRoute ? bare : <AuthGate>{bare}</AuthGate>;
  }

  return (
    <AuthGate>
      <LoadingProvider>
        <div className="flex min-h-screen w-full flex-col bg-muted/30 text-foreground transition-colors duration-300">
          <ImpersonationBanner />
          <div className="flex flex-1 w-full">
            <Sidebar />
            <div className="flex flex-1 flex-col min-w-0">
              <Topbar />
              <MainContent />
            </div>
          </div>
        </div>
      </LoadingProvider>
    </AuthGate>
  );
}

export function AppShell() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ShellSwitch />
        <RealtimeProvider />
        <Toaster />
        <DemoConfigPanel />
        <SessionTerminatedOverlay />
      </AuthProvider>
    </ThemeProvider>
  );
}

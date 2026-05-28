import { Outlet } from "@tanstack/react-router";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

function ImpersonationBanner() {
  const { impersonatedOrg, stopImpersonation } = useAuth();
  if (!impersonatedOrg) return null;
  return (
    <div className="bg-yellow-300 text-yellow-950 border-b border-yellow-500 px-4 py-2 flex items-center justify-between gap-3 text-sm font-medium">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4" />
        <span>MOD IMPERSONARE ACTIV — Organizația: {impersonatedOrg.name}</span>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="h-7 bg-yellow-100 border-yellow-600 text-yellow-950 hover:bg-yellow-200"
        onClick={stopImpersonation}
      >
        Ieși din organizație
      </Button>
    </div>
  );
}

export function AppShell() {
  return (
    <AuthProvider>
      <div className="flex min-h-screen w-full flex-col bg-muted/30">
        <ImpersonationBanner />
        <div className="flex flex-1 w-full">
          <Sidebar />
          <div className="flex flex-1 flex-col min-w-0">
            <Topbar />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
              <Outlet />
            </main>
          </div>
        </div>
      </div>
      <Toaster />
    </AuthProvider>
  );
}

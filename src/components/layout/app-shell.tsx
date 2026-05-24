import { Outlet } from "@tanstack/react-router";
import { AuthProvider } from "@/lib/auth-context";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { Toaster } from "@/components/ui/sonner";

export function AppShell() {
  return (
    <AuthProvider>
      <div className="flex min-h-screen w-full bg-muted/30">
        <Sidebar />
        <div className="flex flex-1 flex-col min-w-0">
          <Topbar />
          <main className="flex-1 p-4 md:p-6 lg:p-8">
            <Outlet />
          </main>
        </div>
      </div>
      <Toaster />
    </AuthProvider>
  );
}

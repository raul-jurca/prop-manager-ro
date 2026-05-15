import { Outlet } from "@tanstack/react-router";
import { RoleProvider } from "@/lib/role-context";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

export function AppShell() {
  return (
    <RoleProvider>
      <div className="flex min-h-screen w-full bg-muted/30">
        <Sidebar />
        <div className="flex flex-1 flex-col min-w-0">
          <Topbar />
          <main className="flex-1 p-4 md:p-6 lg:p-8">
            <Outlet />
          </main>
        </div>
      </div>
    </RoleProvider>
  );
}

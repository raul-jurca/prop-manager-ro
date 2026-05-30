import { createFileRoute } from "@tanstack/react-router";
import { SystemPlaceholder } from "@/components/layouts/system-placeholder";
import { LayoutDashboard } from "lucide-react";

export const Route = createFileRoute("/system/dashboard")({
  component: () => (
    <SystemPlaceholder
      titleKey="system.dashboard"
      icon={LayoutDashboard}
    />
  ),
});

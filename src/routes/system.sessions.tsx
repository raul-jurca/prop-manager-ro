import { createFileRoute } from "@tanstack/react-router";
import { SystemPlaceholder } from "@/components/layouts/system-placeholder";
import { MonitorSmartphone } from "lucide-react";

export const Route = createFileRoute("/system/sessions")({
  component: () => <SystemPlaceholder titleKey="system.sessions" icon={MonitorSmartphone} />,
});

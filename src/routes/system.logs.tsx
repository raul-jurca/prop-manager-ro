import { createFileRoute } from "@tanstack/react-router";
import { SystemPlaceholder } from "@/components/layouts/system-placeholder";
import { Terminal } from "lucide-react";

export const Route = createFileRoute("/system/logs")({
  component: () => <SystemPlaceholder titleKey="system.systemLogs" icon={Terminal} />,
});

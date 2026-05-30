import { createFileRoute } from "@tanstack/react-router";
import { SystemPlaceholder } from "@/components/layouts/system-placeholder";
import { AlertTriangle } from "lucide-react";

export const Route = createFileRoute("/system/security")({
  component: () => <SystemPlaceholder titleKey="system.securityEvents" icon={AlertTriangle} />,
});

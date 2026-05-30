import { createFileRoute } from "@tanstack/react-router";
import { SystemPlaceholder } from "@/components/layouts/system-placeholder";
import { ScrollText } from "lucide-react";

export const Route = createFileRoute("/system/audit")({
  component: () => <SystemPlaceholder titleKey="system.auditTrail" icon={ScrollText} />,
});

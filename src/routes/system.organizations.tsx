import { createFileRoute } from "@tanstack/react-router";
import { SystemPlaceholder } from "@/components/layouts/system-placeholder";
import { Building2 } from "lucide-react";

export const Route = createFileRoute("/system/organizations")({
  component: () => <SystemPlaceholder titleKey="system.organizations" icon={Building2} />,
});

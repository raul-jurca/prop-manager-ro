import { createFileRoute } from "@tanstack/react-router";
import { SystemPlaceholder } from "@/components/layouts/system-placeholder";
import { ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/system/access-control")({
  component: () => <SystemPlaceholder titleKey="system.accessControl" icon={ShieldCheck} />,
});

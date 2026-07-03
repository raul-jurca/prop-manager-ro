import { createFileRoute } from "@tanstack/react-router";
import { SystemPlaceholder } from "@/components/layouts/system-placeholder";
import { Settings2 } from "lucide-react";

export const Route = createFileRoute("/system/settings")({
  component: () => <SystemPlaceholder titleKey="system.platformSettings" icon={Settings2} />,
});

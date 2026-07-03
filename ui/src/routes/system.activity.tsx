import { createFileRoute } from "@tanstack/react-router";
import { SystemPlaceholder } from "@/components/layouts/system-placeholder";
import { Activity } from "lucide-react";

export const Route = createFileRoute("/system/activity")({
  component: () => <SystemPlaceholder titleKey="system.activityFeed" icon={Activity} />,
});

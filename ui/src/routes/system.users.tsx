import { createFileRoute } from "@tanstack/react-router";
import { SystemPlaceholder } from "@/components/layouts/system-placeholder";
import { Users } from "lucide-react";

export const Route = createFileRoute("/system/users")({
  component: () => <SystemPlaceholder titleKey="system.allUsers" icon={Users} />,
});

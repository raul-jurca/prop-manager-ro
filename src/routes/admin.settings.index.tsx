import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/admin/settings/")({
  component: () => (
    <PagePlaceholder
      title="General"
      description="Global platform configuration."
    />
  ),
});

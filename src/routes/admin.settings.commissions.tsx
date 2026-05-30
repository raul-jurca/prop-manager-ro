import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/admin/settings/commissions")({
  component: () => (
    <PagePlaceholder
      title="Commissions & Taxes"
      description="Configure platform commissions, fees, and tax rates."
    />
  ),
});

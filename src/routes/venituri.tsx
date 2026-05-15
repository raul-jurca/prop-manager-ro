import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/venituri")({
  component: () => (
    <PagePlaceholder
      title="Venituri"
      description="Rapoarte financiare și payout-uri pentru proprietăți."
    />
  ),
});

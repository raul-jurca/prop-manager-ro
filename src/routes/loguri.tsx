import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/loguri")({
  component: () => (
    <PagePlaceholder
      title="Loguri sistem"
      description="Jurnalele aplicației pentru diagnoză și monitorizare."
    />
  ),
});

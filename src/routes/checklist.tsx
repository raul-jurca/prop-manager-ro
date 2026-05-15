import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/checklist")({
  component: () => (
    <PagePlaceholder
      title="Checklist"
      description="Verifică toate cerințele înainte de a trimite spre aprobare."
    />
  ),
});

import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/aprobari")({
  component: () => (
    <PagePlaceholder
      title="Aprobări"
      description="Anunțuri în așteptare pentru aprobare și publicare."
    />
  ),
});

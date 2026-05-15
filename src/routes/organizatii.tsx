import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/organizatii")({
  component: () => (
    <PagePlaceholder
      title="Organizații"
      description="Companii și echipe care folosesc platforma."
    />
  ),
});

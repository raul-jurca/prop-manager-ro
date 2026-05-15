import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/setari")({
  component: () => (
    <PagePlaceholder
      title="Setări platformă"
      description="Configurări globale pentru întreaga platformă."
    />
  ),
});

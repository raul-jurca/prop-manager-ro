import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/trimitere")({
  component: () => (
    <PagePlaceholder
      title="Trimite spre aprobare"
      description="Trimite anunțurile finalizate către managerul de publicare."
    />
  ),
});

import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/anunturi")({
  component: () => (
    <PagePlaceholder
      title="Anunțuri"
      description="Gestionează anunțurile aflate în pregătire pentru publicare."
    />
  ),
});

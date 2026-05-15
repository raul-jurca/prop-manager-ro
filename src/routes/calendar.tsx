import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/calendar")({
  component: () => (
    <PagePlaceholder
      title="Calendar rezervări"
      description="Vizualizare unificată a rezervărilor de pe toate canalele."
    />
  ),
});

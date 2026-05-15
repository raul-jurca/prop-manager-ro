import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/utilizatori")({
  component: () => (
    <PagePlaceholder
      title="Utilizatori"
      description="Administrează conturile de utilizator și permisiunile."
    />
  ),
});

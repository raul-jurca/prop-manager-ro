import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/proprietati")({
  component: () => (
    <PagePlaceholder
      title="Proprietățile mele"
      description="Adaugă și administrează proprietățile listate pe platformă."
    />
  ),
});

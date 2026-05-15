import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/fotografii")({
  component: () => (
    <PagePlaceholder
      title="Fotografii"
      description="Încarcă și organizează fotografiile pentru fiecare proprietate."
    />
  ),
});

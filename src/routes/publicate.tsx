import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/publicate")({
  component: () => (
    <PagePlaceholder
      title="Anunțuri publicate"
      description="Listă cu anunțurile distribuite către platformele OTA."
    />
  ),
});

import { createFileRoute } from "@tanstack/react-router";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/platforme")({
  component: () => (
    <PagePlaceholder
      title="Platforme OTA"
      description="Conectare și status pentru Booking, Airbnb și alte canale."
    />
  ),
});

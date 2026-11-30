import { createFileRoute } from "@tanstack/react-router";
import { LegacyRedirect } from "@/components/layout/legacy-redirect";

export const Route = createFileRoute("/venituri")({
  component: () => <LegacyRedirect path="/venituri" />,
});

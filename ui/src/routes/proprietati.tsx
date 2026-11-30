import { createFileRoute } from "@tanstack/react-router";
import { LegacyRedirect } from "@/components/layout/legacy-redirect";

export const Route = createFileRoute("/proprietati")({
  component: () => <LegacyRedirect path="/proprietati" />,
});

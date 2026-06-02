import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/org/settings/branding")({
  component: () => <Navigate to="/org/details" replace />,
});

import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/loguri")({
  component: Page,
});

function Page() {
  const { t } = useTranslation();
  return (
    <PagePlaceholder
      title={t("placeholder.routes.loguri.title")}
      description={t("placeholder.routes.loguri.description")}
    />
  );
}

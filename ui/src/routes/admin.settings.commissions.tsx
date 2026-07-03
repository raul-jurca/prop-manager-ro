import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const Route = createFileRoute("/admin/settings/commissions")({
  component: Page,
});

function Page() {
  const { t } = useTranslation();
  return (
    <PagePlaceholder
      title={t("placeholder.routes.adminCommissions.title")}
      description={t("placeholder.routes.adminCommissions.description")}
    />
  );
}

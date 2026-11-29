import { useTranslation } from "react-i18next";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

interface QueryErrorStateProps {
  onRetry: () => void;
}

/** Inline error for a failed query (queries never toast), with a retry button. */
export function QueryErrorState({ onRetry }: QueryErrorStateProps) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={AlertCircle}
      title={t("errors.tryAgain")}
      action={
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      }
    />
  );
}

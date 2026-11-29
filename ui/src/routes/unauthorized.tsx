import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useAuthSession } from "@/lib/auth-context";

export const Route = createFileRoute("/unauthorized")({
  head: () => ({ meta: [{ title: "Access Denied" }] }),
  component: UnauthorizedPage,
});

function UnauthorizedPage() {
  const { t } = useTranslation();
  const { role } = useAuthSession();

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center space-y-4">
        <div className="mx-auto h-14 w-14 rounded-full bg-red-500/10 border border-red-500/40 flex items-center justify-center">
          <ShieldAlert className="h-7 w-7 text-red-500" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("errors.403")}</h1>
        <p className="text-sm text-muted-foreground">{t("system.systemRestricted")}</p>
        {role && (
          <p className="text-xs text-muted-foreground">
            {t("auth.currentRole")}: <span className="font-medium">{t(`roles.${role}`)}</span>
          </p>
        )}
        <div className="flex justify-center gap-2 pt-2">
          <Button asChild>
            <Link to="/">{t("auth.backToDashboard")}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/login">{t("auth.backToLogin")}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

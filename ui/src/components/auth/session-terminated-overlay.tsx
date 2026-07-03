import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { onSessionTerminated } from "@/lib/session-events";
import { useAuth } from "@/lib/auth-context";

export function SessionTerminatedOverlay() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    return onSessionTerminated(() => setOpen(true));
  }, []);

  if (!open) return null;

  const clearAuth = () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("auth-token");
      window.localStorage.setItem("pms.signedOut", "true");
    }
    logout();
  };

  const goSignIn = () => {
    clearAuth();
    setOpen(false);
    navigate({ to: "/login" });
  };
  const goReset = () => {
    clearAuth();
    setOpen(false);
    navigate({ to: "/reset-password" });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-lg bg-background shadow-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5 text-amber-500" />
          <h2 className="text-lg font-semibold text-foreground">
            {t("auth.sessionTerminatedTitle")}
          </h2>
        </div>
        <p className="text-sm text-muted-foreground">
          {t("auth.sessionTerminatedBody")}
        </p>
        <p className="text-sm text-muted-foreground">
          {t("auth.sessionTerminatedWarning")}
        </p>
        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          <Button
            variant="outline"
            className="w-full"
            onClick={goReset}
          >
            {t("auth.resetPassword")}
          </Button>
          <Button
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
            onClick={goSignIn}
          >
            {t("auth.signInAgain")}
          </Button>
        </div>
      </div>
    </div>
  );
}

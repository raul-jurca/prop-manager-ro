import { useEffect, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthSession } from "@/lib/auth-context";

/**
 * Renders its children only for an authenticated session. While the session is
 * being restored it shows a full-screen spinner; once it is known to be absent it
 * redirects to `/login` (with `reason=session_expired` when a session was lost); when
 * it could not be verified (API unreachable) it offers a retry.
 * In mock mode the status is always "authenticated", so there is no login wall.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { status, sessionLost, refreshSession } = useAuthSession();

  useEffect(() => {
    if (status !== "unauthenticated") return;
    void navigate({
      to: "/login",
      search: sessionLost ? { reason: "session_expired" } : {},
      replace: true,
    });
  }, [status, sessionLost, navigate]);

  if (status === "authenticated") return <>{children}</>;

  // The API could not be reached: offer a retry instead of signing the user out.
  if (status === "error") {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center gap-4 bg-background px-4 text-center">
        <p className="text-sm text-muted-foreground">{t("errors.tryAgain")}</p>
        <Button onClick={() => void refreshSession()}>{t("common.retry")}</Button>
      </div>
    );
  }

  return (
    <div
      className="flex min-h-screen w-full items-center justify-center bg-background"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      <span className="sr-only">{t("common.loading")}</span>
    </div>
  );
}

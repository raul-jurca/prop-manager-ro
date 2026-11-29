import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { AuthLayout, AuthLogo } from "@/components/auth/auth-layout";
import { ActiveSessionDialog } from "@/components/auth/active-session-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ApiError } from "@/lib/api-client";
import { useAuthSession } from "@/lib/auth-context";
import { resolveDashboardPath } from "@/lib/auth-routing";
import { clearSignedOut } from "@/lib/auth-token";
import { ROLES, type Role } from "@/lib/roles";
import { USE_MOCKS } from "@/lib/use-mocks";
import {
  authService,
  isActiveSessionConflict,
  type ActiveSessionInfo,
} from "@/services/auth.service";

interface LoginSearch {
  reason?: "session_expired";
}

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [{ title: "Sign In | PMS Platform" }],
  }),
  validateSearch: (search: Record<string, unknown>): LoginSearch =>
    search.reason === "session_expired" ? { reason: "session_expired" } : {},
  component: LoginPage,
});

const makeSchema = (t: (k: string) => string) =>
  z.object({
    email: z.string().email(t("auth.invalidEmail")),
    password: z.string().min(1, t("auth.passwordRequired")),
  });
type FormValues = z.infer<ReturnType<typeof makeSchema>>;

const DEMO_ROLES: { role: Role }[] = [
  { role: "SYSTEM_ADMINISTRATOR" },
  { role: "OWNER" },
  { role: "AGENT" },
  { role: "PUBLISHING_MANAGER" },
  { role: "ORG_ADMIN" },
  { role: "DEVELOPER" },
];

function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { reason } = Route.useSearch();
  const { setRole, refreshSession, logout } = useAuthSession();
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [activeSession, setActiveSession] = useState<ActiveSessionInfo | null>(null);
  const [confirmToken, setConfirmToken] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const {
    register,
    handleSubmit,
    setFocus,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(makeSchema(t)),
    defaultValues: { email: "", password: "" },
  });

  useEffect(() => {
    setFocus("email");
  }, [setFocus]);

  useEffect(() => {
    if (!infoMessage) return;
    const id = window.setTimeout(() => setInfoMessage(null), 4000);
    return () => window.clearTimeout(id);
  }, [infoMessage]);

  const goToDashboardFor = (role: Role) => navigate({ to: resolveDashboardPath(role) });

  /** Resolves false when the new session could not be loaded (real mode). */
  const finalizeLogin = async (): Promise<boolean> => {
    clearSignedOut();
    if (USE_MOCKS) {
      // The demo form always signs in as OWNER; the demo buttons pick a role.
      setRole("OWNER");
      goToDashboardFor("OWNER");
      return true;
    }
    const user = await refreshSession();
    if (!user) {
      // Do not leave a half-open server session behind (it would 409 the next attempt).
      await logout();
      return false;
    }
    goToDashboardFor(user.role);
    return true;
  };

  // 423 LOCKED: inactive user or suspended organization.
  const errorMessage = (err: unknown, fallbackKey: string) =>
    err instanceof ApiError && err.status === 423 ? t("auth.accountLocked") : t(fallbackKey);

  const onSubmit = async (values: FormValues) => {
    setSubmitError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      const result = await authService.login(values.email, values.password);
      if (isActiveSessionConflict(result)) {
        setActiveSession(result.existingSession);
        setConfirmToken(result.confirmToken);
        return;
      }
      if (!(await finalizeLogin())) setSubmitError(t("errors.tryAgain"));
    } catch (err) {
      setSubmitError(errorMessage(err, "auth.invalidCredentials"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOverride = () => {
    setActiveSession(null);
    setConfirmToken(null);
    setInfoMessage(t("auth.loginCancelled"));
  };

  const handleConfirmOverride = async () => {
    if (!confirmToken) return;
    setConfirming(true);
    setSubmitError(null);
    try {
      await authService.confirmSessionOverride(confirmToken);
      setActiveSession(null);
      setConfirmToken(null);
      if (!(await finalizeLogin())) setSubmitError(t("errors.tryAgain"));
    } catch (err) {
      setActiveSession(null);
      setConfirmToken(null);
      setSubmitError(errorMessage(err, "auth.sessionConfirmationFailed"));
    } finally {
      setConfirming(false);
    }
  };

  const mockLogin = (role: Role) => {
    clearSignedOut();
    setRole(role);
    goToDashboardFor(role);
  };

  const showDemoRoles = USE_MOCKS && import.meta.env.DEV;
  const dialogOpen = activeSession !== null;

  return (
    <AuthLayout>
      <div className={dialogOpen ? "blur-sm pointer-events-none select-none" : undefined}>
        <AuthLogo />

        <div>
          <h1 className="text-xl font-semibold text-foreground">{t("auth.login")}</h1>
          <p className="mt-1 text-sm text-gray-500">{t("auth.welcomeBack")}</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 flex flex-col gap-y-5">
          {reason === "session_expired" && !submitError && (
            <Alert>
              <AlertDescription>{t("errors.sessionExpired")}</AlertDescription>
            </Alert>
          )}

          {submitError && (
            <Alert variant="destructive">
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="email">{t("auth.email")}</Label>
            <Input
              id="email"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              {...register("email")}
            />
            {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">{t("auth.password")}</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                {...register("password")}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-gray-600"
                aria-label={showPassword ? t("common.hidePassword") : t("common.showPassword")}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
            <div className="flex justify-end pt-1">
              <Link to="/reset-password" className="text-sm text-indigo-600 hover:text-indigo-500">
                {t("auth.forgotPassword")}
              </Link>
            </div>
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {t("auth.signingIn")}
              </>
            ) : (
              t("auth.loginButton")
            )}
          </Button>

          {infoMessage && <p className="text-sm text-blue-600 text-center mt-2">{infoMessage}</p>}
        </form>

        {showDemoRoles && (
          <div className="mt-8">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-gray-200 dark:border-gray-800" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white dark:bg-gray-950 px-2 text-gray-400">
                  {t("auth.orContinueAs")}
                </span>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {DEMO_ROLES.map(({ role }) => (
                <Button
                  key={role}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => mockLogin(role)}
                >
                  {t(`roles.${role}`)}
                </Button>
              ))}
            </div>
            <p className="mt-2 text-center text-[11px] text-gray-400">
              {t("auth.demoCredentials", { email: ROLES.OWNER.user.email })}
            </p>
          </div>
        )}
      </div>

      <ActiveSessionDialog
        open={dialogOpen}
        session={activeSession}
        confirming={confirming}
        onCancel={handleCancelOverride}
        onConfirm={handleConfirmOverride}
      />
    </AuthLayout>
  );
}

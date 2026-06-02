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
import { useAuth } from "@/lib/auth-context";
import { ROLES, type Role } from "@/lib/roles";
import {
  authService,
  isActiveSessionConflict,
  type ActiveSessionInfo,
} from "@/services/auth.service";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [{ title: "Sign In | PMS Platform" }],
  }),
  component: LoginPage,
});

const schema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});
type FormValues = z.infer<typeof schema>;

const DEMO_ROLES: { role: Role; label: string }[] = [
  { role: "SYSTEM_ADMINISTRATOR", label: "System Admin" },
  { role: "OWNER", label: "Owner" },
  { role: "AGENT", label: "Agent" },
  { role: "PUBLISHING_MANAGER", label: "Manager" },
  { role: "ORG_ADMIN", label: "Org Admin" },
  { role: "DEVELOPER", label: "Developer" },
];

function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setRole } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [activeSession, setActiveSession] =
    useState<ActiveSessionInfo | null>(null);
  const [confirmToken, setConfirmToken] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const {
    register,
    handleSubmit,
    setFocus,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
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

  const goToDashboardFor = (role: Role) => {
    if (role === "SYSTEM_ADMINISTRATOR") navigate({ to: "/system/dashboard" });
    else if (role === "ORG_ADMIN") navigate({ to: "/org/details" });
    else if (role === "DEVELOPER") navigate({ to: "/loguri" });
    else navigate({ to: "/" });
  };

  const finalizeLogin = () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("pms.signedOut");
    }
    setRole("OWNER");
    goToDashboardFor("OWNER");
  };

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
      finalizeLogin();
    } catch {
      setSubmitError("Invalid email or password. Please try again.");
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
      finalizeLogin();
    } catch {
      setActiveSession(null);
      setConfirmToken(null);
      setSubmitError("Session confirmation failed. Please try again.");
    } finally {
      setConfirming(false);
    }
  };

  const mockLogin = (role: Role) => {
    localStorage.removeItem("pms.signedOut");
    setRole(role);
    goToDashboardFor(role);
  };

  const isDev = import.meta.env.DEV;
  const dialogOpen = activeSession !== null;

  return (
    <AuthLayout>
      <div
        className={
          dialogOpen ? "blur-sm pointer-events-none select-none" : undefined
        }
      >
        <AuthLogo />

        <div>
          <h1 className="text-xl font-semibold text-foreground">
            {t("auth.login")}
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Welcome back. Sign in to continue.
          </p>
        </div>

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="mt-6 flex flex-col gap-y-5"
        >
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
            {errors.email && (
              <p className="text-xs text-red-600">{errors.email.message}</p>
            )}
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
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {errors.password && (
              <p className="text-xs text-red-600">{errors.password.message}</p>
            )}
            <div className="flex justify-end pt-1">
              <Link
                to="/reset-password"
                className="text-sm text-indigo-600 hover:text-indigo-500"
              >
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
                Signing in...
              </>
            ) : (
              t("auth.loginButton")
            )}
          </Button>

          {infoMessage && (
            <p className="text-sm text-blue-600 text-center mt-2">
              {infoMessage}
            </p>
          )}
        </form>

        {isDev && (
          <div className="mt-8">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-gray-200 dark:border-gray-800" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white dark:bg-gray-950 px-2 text-gray-400">
                  or continue as
                </span>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {DEMO_ROLES.map(({ role, label }) => (
                <Button
                  key={role}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => mockLogin(role)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <p className="mt-2 text-center text-[11px] text-gray-400">
              Demo: {ROLES.OWNER.user.email} / any password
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

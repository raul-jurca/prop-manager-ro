import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ChevronLeft, CheckCircle, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { AuthLayout, AuthLogo } from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [{ title: "Reset Password | PMS Platform" }],
  }),
  component: ResetPasswordPage,
});

const makeSchema = (t: (k: string) => string) =>
  z.object({
    email: z.string().email(t("auth.invalidEmail")),
  });
type FormValues = z.infer<ReturnType<typeof makeSchema>>;


function ResetPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [sentEmail, setSentEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(makeSchema(t)),
    defaultValues: { email: "" },
  });


  const onSubmit = async (values: FormValues) => {
    setSubmitting(true);
    await new Promise((r) => setTimeout(r, 1500));
    setSubmitting(false);
    setSentEmail(values.email);
  };

  return (
    <AuthLayout>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => navigate({ to: "/login" })}
        className="mb-6 self-start -ml-2"
      >
        <ChevronLeft className="mr-1 h-4 w-4" />
        {t("auth.backToLogin")}
      </Button>

      <AuthLogo />

      <div>
        <h1 className="text-xl font-semibold text-foreground">
          {t("auth.resetPassword")}
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          {t("auth.resetEnterEmail")}
        </p>
      </div>

      <div className="mt-6 transition-opacity duration-300" key={sentEmail ? "success" : "form"}>
        {sentEmail ? (
          <div className="rounded-lg bg-green-50 dark:bg-green-950 p-6 text-center animate-in fade-in duration-300">
            <CheckCircle className="mx-auto h-10 w-10 text-green-600" />
            <h2 className="mt-3 font-semibold text-foreground">
              {t("auth.checkEmail")}
            </h2>
            <p className="mt-2 text-sm text-gray-500">
              {t("auth.resetEmailSent", { email: sentEmail })} {t("auth.resetEmailCheckInbox")}
            </p>
            <Button
              variant="outline"
              className="mt-5 w-full"
              onClick={() => navigate({ to: "/login" })}
            >
              {t("auth.backToLogin")}
            </Button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="flex flex-col gap-y-5 animate-in fade-in duration-300"
          >
            <div className="space-y-1.5">
              <Label htmlFor="email">{t("auth.email")}</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                autoFocus
                {...register("email")}
              />
              {errors.email && (
                <p className="text-xs text-red-600">{errors.email.message}</p>
              )}
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t("auth.sendingDots")}
                </>
              ) : (
                t("auth.sendResetLink")
              )}
            </Button>

            <p className="text-center text-sm text-gray-500">
              {t("auth.rememberedPassword")}{" "}
              <Link to="/login" className="text-indigo-600 hover:text-indigo-500">
                {t("auth.login")}
              </Link>
            </p>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}

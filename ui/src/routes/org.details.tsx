import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/lib/auth-context";
import { organizations } from "@/data/mockData";
import type { Organization } from "@/types/organization.types";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { OrgBrandingSection } from "@/components/org/org-branding-section";

export const Route = createFileRoute("/org/details")({
  component: OrgDetailsPage,
});

function OrgDetailsPage() {
  const { t } = useTranslation();
  const { organization } = useAuth();
  const org = organization!;

  const [draft, setDraft] = useState<Organization>({ ...org });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 250);
    return () => clearTimeout(timer);
  }, []);

  const save = () => {
    const idx = organizations.findIndex((o) => o.id === org.id);
    if (idx >= 0) organizations[idx] = { ...draft };
    toast.success(t("orgAdmin.details.saved"));
  };

  if (isLoading) return <OrgDetailsSkeleton />;


  return (
    <div className="space-y-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("orgAdmin.details.title")}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {t("orgAdmin.details.subtitle")}
          </p>
        </div>
        <Badge variant="outline">
          {draft.status === "SUSPENDED"
            ? t("orgAdmin.details.statusSuspended")
            : t("orgAdmin.details.statusActive")}
        </Badge>
      </header>

      <section className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("orgAdmin.details.cardTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Field label={t("orgAdmin.details.name")}>
              <Input
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </Field>
            <Field label={t("orgAdmin.details.cui")}>
              <Input
                value={draft.cui}
                onChange={(e) => setDraft({ ...draft, cui: e.target.value })}
              />
            </Field>
            <Field label={t("orgAdmin.details.city")}>
              <Input
                value={draft.city}
                onChange={(e) => setDraft({ ...draft, city: e.target.value })}
              />
            </Field>
            <Field label={t("orgAdmin.details.plan")}>
              <Input value={draft.plan ?? "Starter"} readOnly className="bg-muted" />
              <p className="text-xs text-muted-foreground mt-1">
                {t("orgAdmin.details.planHint")}
              </p>
            </Field>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button onClick={save} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            {t("orgAdmin.details.save")}
          </Button>
        </div>
      </section>

      <Separator />

      <OrgBrandingSection />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function OrgDetailsSkeleton() {
  return (
    <div className="space-y-8">
      <header className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-6 w-16 rounded-full" />
      </header>

      <section className="space-y-4">
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-40" />
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </CardContent>
        </Card>
        <div className="flex justify-end">
          <Skeleton className="h-10 w-44" />
        </div>
      </section>

      <Separator />

      <section className="space-y-4">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i}>
                <CardContent className="pt-6 space-y-3">
                  <Skeleton className="h-4 w-32" />
                  <div className="flex items-center gap-4">
                    <Skeleton className="h-16 w-24 rounded-md" />
                    <div className="flex flex-col gap-2">
                      <Skeleton className="h-8 w-32" />
                      <Skeleton className="h-8 w-28" />
                    </div>
                  </div>
                  <Skeleton className="h-3 w-3/4" />
                </CardContent>
              </Card>
            ))}
            <Skeleton className="h-11 w-full" />
          </div>
          <div className="space-y-3">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="w-full" style={{ height: 560 * 0.55, maxWidth: 900 * 0.55 }} />
            <Skeleton className="h-3 w-48 mx-auto" />
          </div>
        </div>
      </section>
    </div>
  );
}


import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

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
  const { organization } = useAuth();
  const org = organization!;

  const [draft, setDraft] = useState<Organization>({ ...org });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setIsLoading(false), 250);
    return () => clearTimeout(t);
  }, []);

  const save = () => {
    const idx = organizations.findIndex((o) => o.id === org.id);
    if (idx >= 0) organizations[idx] = { ...draft };
    toast.success("Detaliile organizației au fost salvate.");
  };

  if (isLoading) return <OrgDetailsSkeleton />;


  return (
    <div className="space-y-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Organizația mea
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Vizualizează și editează detaliile și personalizarea organizației tale.
          </p>
        </div>
        <Badge variant="outline">
          {draft.status === "SUSPENDED" ? "Suspendat" : "Activ"}
        </Badge>
      </header>

      <section className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Date organizație</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Field label="Nume organizație">
              <Input
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </Field>
            <Field label="CUI">
              <Input
                value={draft.cui}
                onChange={(e) => setDraft({ ...draft, cui: e.target.value })}
              />
            </Field>
            <Field label="Oraș">
              <Input
                value={draft.city}
                onChange={(e) => setDraft({ ...draft, city: e.target.value })}
              />
            </Field>
            <Field label="Plan">
              <Input value={draft.plan ?? "Starter"} readOnly className="bg-muted" />
              <p className="text-xs text-muted-foreground mt-1">
                Planul este gestionat de Administratorul de Sistem.
              </p>
            </Field>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button onClick={save} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            Salvează modificările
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

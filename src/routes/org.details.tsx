import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

import { useAuth } from "@/lib/auth-context";
import {
  useOrganization,
  useUpdateOrganization,
} from "@/hooks/queries/use-organizations";
import type { SystemOrganization } from "@/types/organization.types";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/org/details")({
  component: OrgDetailsPage,
});

function OrgDetailsPage() {
  const { organization } = useAuth();
  const orgId = organization!.id;

  const { data: org } = useOrganization(orgId);
  const updateOrg = useUpdateOrganization();

  // Local draft mirrors fetched org (or falls back to auth org while loading).
  const [draft, setDraft] = useState<Partial<SystemOrganization>>({
    id: orgId,
    name: organization?.name ?? "",
    cui: organization?.cui ?? "",
    city: organization?.city ?? "",
  });

  useEffect(() => {
    if (org) setDraft(org);
  }, [org]);

  const save = async () => {
    await updateOrg.mutateAsync({
      id: orgId,
      data: {
        name: draft.name ?? "",
        cui: draft.cui ?? "",
        city: draft.city ?? "",
      } as Partial<SystemOrganization>,
    });
    toast.success("Detaliile organizației au fost salvate.");
  };

  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Organizația mea
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Vizualizează și editează detaliile organizației tale.
          </p>
        </div>
        <Badge variant="outline">
          {org?.status === "SUSPENDED" ? "Suspendat" : "Activ"}
        </Badge>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Date organizație</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Nume organizație">
            <Input
              value={draft.name ?? ""}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <Field label="CUI">
            <Input
              value={draft.cui ?? ""}
              onChange={(e) => setDraft({ ...draft, cui: e.target.value })}
            />
          </Field>
          <Field label="Oraș">
            <Input
              value={draft.city ?? ""}
              onChange={(e) => setDraft({ ...draft, city: e.target.value })}
            />
          </Field>
          <Field label="Plan">
            <Input value={org?.plan ?? "Starter"} readOnly className="bg-muted" />
            <p className="text-xs text-muted-foreground mt-1">
              Planul este gestionat de Administratorul de Sistem.
            </p>
          </Field>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button
          onClick={save}
          disabled={updateOrg.isPending}
          className="bg-indigo-600 hover:bg-indigo-700 text-white"
        >
          {updateOrg.isPending ? "Se salvează…" : "Salvează modificările"}
        </Button>
      </div>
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

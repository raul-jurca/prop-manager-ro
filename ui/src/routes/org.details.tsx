import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/lib/auth-context";
import { organizationSaveErrorMessage } from "@/lib/mutation-errors";
import {
  ORG_ADMIN_EDITABLE_FIELDS,
  toOrgAdminPatch,
  type OrgAdminEditableField,
} from "@/lib/organization-payload";
import { useOrganization, useUpdateOrganization } from "@/hooks/queries/use-organizations";
import type { SystemOrganization } from "@/types/organization.types";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { OrgBrandingSection } from "@/components/org/org-branding-section";
import { QueryErrorState } from "@/components/shared/query-error-state";

export const Route = createFileRoute("/org/details")({
  component: OrgDetailsPage,
});

type EditableValues = Pick<SystemOrganization, OrgAdminEditableField>;

/** i18n label key per ORG_ADMIN-editable field. */
const FIELD_LABEL: Record<OrgAdminEditableField, string> = {
  name: "orgAdmin.details.name",
  address: "orgAdmin.details.address",
  city: "orgAdmin.details.city",
  county: "orgAdmin.details.county",
  contactEmail: "orgAdmin.details.contactEmail",
  contactPhone: "orgAdmin.details.contactPhone",
  website: "orgAdmin.details.website",
};

const FIELD_INPUT_TYPE: Partial<Record<OrgAdminEditableField, string>> = {
  contactEmail: "email",
  contactPhone: "tel",
  website: "url",
};

function editableValues(org: SystemOrganization): EditableValues {
  const values = {} as EditableValues;
  for (const key of ORG_ADMIN_EDITABLE_FIELDS) values[key] = org[key];
  return values;
}

function OrgDetailsPage() {
  const { organization } = useAuth();
  const orgQuery = useOrganization(organization?.id ?? "");

  if (orgQuery.isError) return <QueryErrorState onRetry={() => void orgQuery.refetch()} />;
  if (!orgQuery.data) return <OrgDetailsSkeleton />;
  return <OrgDetailsContent key={orgQuery.data.id} org={orgQuery.data} />;
}

function OrgDetailsContent({ org }: { org: SystemOrganization }) {
  const { t } = useTranslation();
  const { refreshSession } = useAuth();
  const updateOrg = useUpdateOrganization();

  // `saved` is the baseline the patch is computed against (the last saved values).
  const [saved, setSaved] = useState<EditableValues>(() => editableValues(org));
  const [draft, setDraft] = useState<EditableValues>(saved);

  const save = async () => {
    const patch = toOrgAdminPatch(draft, saved);
    if (Object.keys(patch).length === 0) {
      toast.info(t("orgAdmin.details.noChanges"));
      return;
    }
    try {
      const updated = await updateOrg.mutateAsync({ id: org.id, data: patch });
      const next = editableValues(updated);
      setSaved(next);
      setDraft(next);
      toast.success(t("orgAdmin.details.saved"));
      // The shell reads the org name from the session (`/auth/me`).
      await refreshSession();
    } catch (err) {
      toast.error(organizationSaveErrorMessage(err, t));
    }
  };

  const lockedFields: { label: string; value: string }[] = [
    { label: t("orgAdmin.details.cui"), value: org.cui },
    { label: t("orgAdmin.details.plan"), value: org.plan },
    { label: t("orgAdmin.details.subdomain"), value: org.subdomain },
    { label: t("orgAdmin.details.maxUsers"), value: String(org.maxUsers) },
  ];

  return (
    <div className="space-y-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("orgAdmin.details.title")}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t("orgAdmin.details.subtitle")}</p>
        </div>
        <Badge variant="outline">
          {org.status === "SUSPENDED"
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
            {ORG_ADMIN_EDITABLE_FIELDS.map((key) => (
              <Field key={key} label={t(FIELD_LABEL[key])}>
                <Input
                  type={FIELD_INPUT_TYPE[key] ?? "text"}
                  value={draft[key]}
                  onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                />
              </Field>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("orgAdmin.details.lockedTitle")}</CardTitle>
            <p className="text-xs text-muted-foreground">{t("orgAdmin.details.planHint")}</p>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {lockedFields.map((f) => (
              <Field key={f.label} label={f.label}>
                <Input value={f.value} readOnly className="bg-muted cursor-not-allowed" />
              </Field>
            ))}
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button
            onClick={save}
            disabled={updateOrg.isPending}
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {t("orgAdmin.details.save")}
          </Button>
        </div>
      </section>

      <Separator />

      <OrgBrandingSection orgId={org.id} orgName={org.name} />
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

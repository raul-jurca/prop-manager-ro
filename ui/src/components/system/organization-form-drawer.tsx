import { useEffect, useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format } from "date-fns";
import { toast } from "sonner";
import { AlertTriangle, CalendarIcon, Eye, EyeOff, Upload } from "lucide-react";

import { useAppTranslation } from "@/hooks/use-app-translation";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Progress } from "@/components/ui/progress";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { LogoBrand } from "@/components/shared/logo-brand";
import { cn } from "@/lib/utils";
import {
  BRAND_COLOR_PRESETS,
  PLAN_DEFAULT_USERS,
  ROMANIAN_COUNTIES,
  type SystemOrganization,
  type SystemOrgPlan,
} from "@/data/mock-system-organizations";

const cuiRegex = /^RO\d{2,10}$/;
const subdomainRegex = /^[a-z0-9-]+$/;
const phoneRegex = /^\+?\d[\d\s-]{6,}$/;

const schema = z
  .object({
    name: z.string().min(3, "system.form.valMin3"),
    cui: z.string().regex(cuiRegex, "system.form.valCui"),
    legalForm: z.enum(["SRL", "SA", "PFA", "SNC", "RA", "Other"]),
    registrationNumber: z.string().optional().default(""),
    address: z.string().min(3, "system.form.valRequired"),
    city: z.string().min(2, "system.form.valRequired"),
    county: z.string().min(2, "system.form.valRequired"),
    contactEmail: z.string().email("system.form.valInvalidEmail"),
    contactPhone: z
      .string()
      .optional()
      .default("")
      .refine((v) => !v || phoneRegex.test(v), "system.form.valInvalidPhone"),
    website: z
      .string()
      .optional()
      .default("")
      .refine((v) => !v || /^https?:\/\//.test(v), "system.form.valHttp"),
    subdomain: z
      .string()
      .min(3, "system.form.valMin3Short")
      .max(30, "system.form.valMax30")
      .regex(subdomainRegex, "system.form.valSubdomainChars"),
    plan: z.enum(["Basic", "Pro", "Enterprise"]),
    maxUsers: z.coerce.number().int().min(1),
    status: z.enum(["ACTIVE", "SUSPENDED", "PENDING"]),
    loginImageUrl: z.string().optional().default(""),
    logoUrl: z.string().optional().default(""),
    tagline: z.string().max(80).optional().default(""),
    primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "system.form.valInvalidHex"),
    superUserMode: z.enum(["assign", "create", "none"]).default("none"),
    superUserExistingEmail: z.string().optional().default(""),
    superUserFirstName: z.string().optional().default(""),
    superUserLastName: z.string().optional().default(""),
    superUserEmail: z.string().optional().default(""),
    superUserTempPassword: z.string().optional().default(""),
    superUserTempPasswordConfirm: z.string().optional().default(""),
    maxProperties: z.coerce.number().int().default(-1),
    maxListingsPerProperty: z.coerce.number().int().min(1).default(5),
    billingEmail: z.string().email("system.form.valInvalidEmail"),
    renewalDate: z.string().min(1, "system.form.valRequired"),
    billingStatus: z.enum(["UP_TO_DATE", "OVERDUE", "SUSPENDED"]),
    internalNotes: z.string().max(500).optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (data.superUserMode === "create") {
      if (!data.superUserFirstName)
        ctx.addIssue({
          code: "custom",
          path: ["superUserFirstName"],
          message: "system.form.valRequired",
        });
      if (!data.superUserLastName)
        ctx.addIssue({
          code: "custom",
          path: ["superUserLastName"],
          message: "system.form.valRequired",
        });
      if (!data.superUserEmail || !/.+@.+\..+/.test(data.superUserEmail))
        ctx.addIssue({
          code: "custom",
          path: ["superUserEmail"],
          message: "system.form.valEmailRequired",
        });
      if (!data.superUserTempPassword || data.superUserTempPassword.length < 8)
        ctx.addIssue({
          code: "custom",
          path: ["superUserTempPassword"],
          message: "system.form.valMin8",
        });
      if (data.superUserTempPassword !== data.superUserTempPasswordConfirm)
        ctx.addIssue({
          code: "custom",
          path: ["superUserTempPasswordConfirm"],
          message: "system.form.valPwdMismatch",
        });
    }
    if (data.superUserMode === "assign" && !data.superUserExistingEmail) {
      ctx.addIssue({
        code: "custom",
        path: ["superUserExistingEmail"],
        message: "system.form.valPickUser",
      });
    }
  });

export type OrgFormValues = z.infer<typeof schema>;

const TAB_FIELDS: Record<string, (keyof OrgFormValues)[]> = {
  details: [
    "name",
    "cui",
    "legalForm",
    "address",
    "city",
    "county",
    "contactEmail",
    "contactPhone",
    "website",
    "subdomain",
    "plan",
    "maxUsers",
    "status",
  ],
  branding: ["loginImageUrl", "logoUrl", "tagline", "primaryColor"],
  superUser: [
    "superUserExistingEmail",
    "superUserFirstName",
    "superUserLastName",
    "superUserEmail",
    "superUserTempPassword",
    "superUserTempPasswordConfirm",
  ],
  limits: [
    "maxProperties",
    "maxListingsPerProperty",
    "billingEmail",
    "renewalDate",
    "billingStatus",
    "internalNotes",
  ],
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organization: SystemOrganization | null;
  allSubdomains: string[];
  /** Resolves `true` when the save succeeded; the drawer stays open (keeping the input) otherwise. */
  onSave: (org: SystemOrganization, isNew: boolean, superUserEmail?: string) => Promise<boolean>;
}

function defaultValues(org: SystemOrganization | null): OrgFormValues {
  if (!org) {
    return {
      name: "",
      cui: "",
      legalForm: "SRL",
      registrationNumber: "",
      address: "",
      city: "",
      county: "București",
      contactEmail: "",
      contactPhone: "",
      website: "",
      subdomain: "",
      plan: "Basic",
      maxUsers: 100,
      status: "PENDING",
      loginImageUrl: "",
      logoUrl: "",
      tagline: "",
      primaryColor: "#4F46E5",
      superUserMode: "create",
      superUserExistingEmail: "",
      superUserFirstName: "",
      superUserLastName: "",
      superUserEmail: "",
      superUserTempPassword: "",
      superUserTempPasswordConfirm: "",
      maxProperties: -1,
      maxListingsPerProperty: 5,
      billingEmail: "",
      renewalDate: format(
        new Date(new Date().setFullYear(new Date().getFullYear() + 1)),
        "yyyy-MM-dd",
      ),
      billingStatus: "UP_TO_DATE",
      internalNotes: "",
    };
  }
  return {
    name: org.name,
    cui: org.cui,
    legalForm: org.legalForm,
    registrationNumber: org.registrationNumber,
    address: org.address,
    city: org.city,
    county: org.county,
    contactEmail: org.contactEmail,
    contactPhone: org.contactPhone,
    website: org.website,
    subdomain: org.subdomain,
    plan: org.plan,
    maxUsers: org.maxUsers,
    status: org.status,
    loginImageUrl: org.branding.loginImageUrl || "",
    logoUrl: org.branding.logoUrl || "",
    tagline: org.branding.tagline,
    primaryColor: org.branding.primaryColor,
    superUserMode: "none",
    superUserExistingEmail: "",
    superUserFirstName: "",
    superUserLastName: "",
    superUserEmail: "",
    superUserTempPassword: "",
    superUserTempPasswordConfirm: "",
    maxProperties: org.maxProperties,
    maxListingsPerProperty: org.maxListingsPerProperty,
    billingEmail: org.billingEmail,
    renewalDate: org.renewalDate,
    billingStatus: org.billingStatus,
    internalNotes: org.internalNotes,
  };
}

export function OrganizationFormDrawer({
  open,
  onOpenChange,
  organization,
  allSubdomains,
  onSave,
}: Props) {
  const { t } = useAppTranslation();
  const isEdit = !!organization;
  const [tab, setTab] = useState("details");
  const [showPwd, setShowPwd] = useState(false);

  const form = useForm<OrgFormValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: defaultValues(organization),
    mode: "onBlur",
  });

  useEffect(() => {
    form.reset(defaultValues(organization));
    setTab("details");
  }, [organization, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const values = form.watch();
  const errors = form.formState.errors;

  const tr = (msg?: string) => (msg ? t(msg) : undefined);

  const subdomainTaken = useMemo(() => {
    const sd = (values.subdomain || "").toLowerCase().trim();
    if (!sd) return false;
    return allSubdomains.some(
      (s) =>
        s.toLowerCase() === sd &&
        (!organization || s.toLowerCase() !== organization.subdomain.toLowerCase()),
    );
  }, [values.subdomain, allSubdomains, organization]);

  useEffect(() => {
    const planDefault = PLAN_DEFAULT_USERS[values.plan as SystemOrgPlan];
    const currentMax = Number(values.maxUsers);
    if (Object.values(PLAN_DEFAULT_USERS).includes(currentMax) && currentMax !== planDefault) {
      form.setValue("maxUsers", planDefault);
    }
  }, [values.plan]); // eslint-disable-line

  const tabErrorCount = (key: keyof typeof TAB_FIELDS) =>
    TAB_FIELDS[key].filter((f) => (errors as Record<string, unknown>)[f]).length;

  const handleSubmit = form.handleSubmit(
    async (data) => {
      if (subdomainTaken) {
        setTab("details");
        toast.error(t("system.organizations.toastSubdomainTaken"));
        return;
      }
      const id = organization?.id ?? `sysorg-${Date.now()}`;
      const su = organization?.superUser ?? null;
      let nextSU = su;
      let invitedEmail: string | undefined;
      if (data.superUserMode === "create") {
        nextSU = {
          id: `su-${Date.now()}`,
          firstName: data.superUserFirstName,
          lastName: data.superUserLastName,
          email: data.superUserEmail,
          avatarInitials:
            (data.superUserFirstName[0] || "").toUpperCase() +
            (data.superUserLastName[0] || "").toUpperCase(),
          assignedSince: format(new Date(), "yyyy-MM-dd"),
        };
        invitedEmail = data.superUserEmail;
      } else if (data.superUserMode === "assign") {
        nextSU = {
          id: `su-${Date.now()}`,
          firstName: data.superUserExistingEmail.split("@")[0],
          lastName: "",
          email: data.superUserExistingEmail,
          avatarInitials: data.superUserExistingEmail.slice(0, 2).toUpperCase(),
          assignedSince: format(new Date(), "yyyy-MM-dd"),
        };
      }

      const out: SystemOrganization = {
        id,
        name: data.name,
        cui: data.cui,
        legalForm: data.legalForm,
        registrationNumber: data.registrationNumber || "",
        address: data.address,
        city: data.city,
        county: data.county,
        contactEmail: data.contactEmail,
        contactPhone: data.contactPhone || "",
        website: data.website || "",
        subdomain: data.subdomain.toLowerCase(),
        plan: data.plan,
        maxUsers: Number(data.maxUsers),
        currentUserCount: organization?.currentUserCount ?? 0,
        maxProperties: Number(data.maxProperties),
        maxListingsPerProperty: Number(data.maxListingsPerProperty),
        status: data.status,
        createdAt: organization?.createdAt ?? format(new Date(), "yyyy-MM-dd"),
        totalUsers: organization?.totalUsers ?? 0,
        totalOwners: organization?.totalOwners ?? 0,
        superUser: nextSU,
        billingEmail: data.billingEmail,
        renewalDate: data.renewalDate,
        billingStatus: data.billingStatus,
        internalNotes: data.internalNotes || "",
        branding: {
          ...(organization?.branding ??
            ({
              organizationId: id,
              slug: data.subdomain.toLowerCase(),
              organizationName: data.name,
              logoAltText: data.name,
              loginImageAlt: data.name,
              faviconUrl: null,
            } as never)),
          organizationId: id,
          slug: data.subdomain.toLowerCase(),
          organizationName: data.name,
          loginImageUrl:
            data.loginImageUrl ||
            "https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800&q=80",
          loginImageAlt: data.name,
          logoUrl: data.logoUrl || null,
          logoAltText: data.name,
          tagline: data.tagline || "",
          primaryColor: data.primaryColor,
          faviconUrl: null,
        },
      };
      if (await onSave(out, !organization, invitedEmail)) onOpenChange(false);
    },
    () => {
      const order: (keyof typeof TAB_FIELDS)[] = ["details", "branding", "superUser", "limits"];
      const firstErrTab = order.find((k) => tabErrorCount(k) > 0);
      if (firstErrTab) setTab(firstErrTab);
    },
  );

  const tabLabels = {
    details: t("system.form.tabDetails"),
    branding: t("system.form.tabBranding"),
    superUser: t("system.form.tabSuperUser"),
    limits: t("system.form.tabLimits"),
  } as const;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-[600px] p-0 flex flex-col bg-slate-950 text-slate-100 border-slate-800"
      >
        <SheetHeader className="px-6 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center justify-between">
            <SheetTitle className="text-slate-100">
              {isEdit
                ? t("system.form.editTitle", { name: organization!.name })
                : t("system.form.addTitle")}
            </SheetTitle>
          </div>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <Tabs value={tab} onValueChange={setTab} className="flex flex-1 flex-col overflow-hidden">
            <TabsList className="mx-6 mt-4 grid grid-cols-4 bg-slate-900 shrink-0">
              {(["details", "branding", "superUser", "limits"] as const).map((k) => {
                const count = tabErrorCount(k);
                return (
                  <TabsTrigger
                    key={k}
                    value={k}
                    className="data-[state=active]:bg-slate-800 data-[state=active]:text-slate-100 text-slate-400 text-xs relative"
                  >
                    {tabLabels[k]}
                    {count > 0 && (
                      <Badge className="ml-1.5 h-5 px-1.5 bg-red-500 text-white text-[10px] hover:bg-red-500">
                        {count}
                      </Badge>
                    )}
                  </TabsTrigger>
                );
              })}
            </TabsList>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {/* TAB 1: DETAILS */}
              <TabsContent value="details" className="space-y-6 m-0">
                <Section title={t("system.form.secLegal")}>
                  <Field label={t("system.form.lblOrgName")} error={tr(errors.name?.message)}>
                    <Input {...form.register("name")} className="bg-slate-900 border-slate-700" />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={t("system.form.lblCui")} error={tr(errors.cui?.message)}>
                      <Input
                        placeholder="RO12345678"
                        {...form.register("cui")}
                        className="bg-slate-900 border-slate-700"
                      />
                    </Field>
                    <Field label={t("system.form.lblLegalForm")}>
                      <Controller
                        name="legalForm"
                        control={form.control}
                        render={({ field }) => (
                          <Select value={field.value} onValueChange={field.onChange}>
                            <SelectTrigger className="bg-slate-900 border-slate-700">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {(["SRL", "SA", "PFA", "SNC", "RA", "Other"] as const).map((v) => (
                                <SelectItem key={v} value={v}>
                                  {v}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                    </Field>
                  </div>
                  <Field label={t("system.form.lblRegNo")}>
                    <Input
                      placeholder="J40/123/2020"
                      {...form.register("registrationNumber")}
                      className="bg-slate-900 border-slate-700"
                    />
                  </Field>
                </Section>

                <Section title={t("system.form.secContact")}>
                  <Field label={t("system.form.lblAddress")} error={tr(errors.address?.message)}>
                    <Input
                      {...form.register("address")}
                      className="bg-slate-900 border-slate-700"
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={t("system.form.lblCity")} error={tr(errors.city?.message)}>
                      <Input {...form.register("city")} className="bg-slate-900 border-slate-700" />
                    </Field>
                    <Field label={t("system.form.lblCounty")} error={tr(errors.county?.message)}>
                      <Controller
                        name="county"
                        control={form.control}
                        render={({ field }) => (
                          <Select value={field.value} onValueChange={field.onChange}>
                            <SelectTrigger className="bg-slate-900 border-slate-700">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="max-h-72">
                              {ROMANIAN_COUNTIES.map((c) => (
                                <SelectItem key={c} value={c}>
                                  {c}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                    </Field>
                  </div>
                  <Field
                    label={t("system.form.lblContactEmail")}
                    error={tr(errors.contactEmail?.message)}
                  >
                    <Input
                      type="email"
                      {...form.register("contactEmail")}
                      className="bg-slate-900 border-slate-700"
                    />
                  </Field>
                  <Field
                    label={t("system.form.lblContactPhone")}
                    error={tr(errors.contactPhone?.message)}
                  >
                    <Input
                      placeholder="+40 722 111 222"
                      {...form.register("contactPhone")}
                      className="bg-slate-900 border-slate-700"
                    />
                  </Field>
                  <Field label={t("system.form.lblWebsite")} error={tr(errors.website?.message)}>
                    <Input
                      placeholder="https://"
                      {...form.register("website")}
                      className="bg-slate-900 border-slate-700"
                    />
                  </Field>
                </Section>

                <Section title={t("system.form.secPlatform")}>
                  <Field
                    label={t("system.form.lblSubdomain")}
                    error={
                      tr(errors.subdomain?.message) ||
                      (subdomainTaken ? t("system.organizations.toastSubdomainTaken") : undefined)
                    }
                  >
                    <Input
                      {...form.register("subdomain")}
                      placeholder="my-org"
                      className="bg-slate-900 border-slate-700 font-mono"
                      onChange={(e) => form.setValue("subdomain", e.target.value.toLowerCase())}
                    />
                    <p className="mt-1 text-xs text-slate-400">
                      {t("system.form.loginUrl")}{" "}
                      <span className="font-mono text-indigo-300">
                        {values.subdomain || "subdomain"}.app.ro
                      </span>
                    </p>
                  </Field>

                  <Field label={t("system.form.lblPlan")}>
                    <Controller
                      name="plan"
                      control={form.control}
                      render={({ field }) => (
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { v: "Basic", r: t("system.form.planBasicRange") },
                              { v: "Pro", r: t("system.form.planProRange") },
                              { v: "Enterprise", r: t("system.form.planEntRange") },
                            ] as const
                          ).map((p) => (
                            <button
                              type="button"
                              key={p.v}
                              onClick={() => field.onChange(p.v)}
                              className={cn(
                                "rounded-lg border-2 p-3 text-left transition-colors",
                                field.value === p.v
                                  ? "border-indigo-500 bg-indigo-500/10"
                                  : "border-slate-700 bg-slate-900 hover:border-slate-600",
                              )}
                            >
                              <div className="text-sm font-semibold text-slate-100">{p.v}</div>
                              <div className="text-xs text-slate-400">{p.r}</div>
                            </button>
                          ))}
                        </div>
                      )}
                    />
                  </Field>

                  <Field label={t("system.form.lblMaxUsers")} error={tr(errors.maxUsers?.message)}>
                    <Input
                      type="number"
                      min={1}
                      {...form.register("maxUsers")}
                      className="bg-slate-900 border-slate-700"
                    />
                    <p className="mt-1 text-xs text-slate-400">{t("system.form.maxUsersHelp")}</p>
                  </Field>

                  <Field label={t("system.form.lblStatus")}>
                    <Controller
                      name="status"
                      control={form.control}
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger className="bg-slate-900 border-slate-700">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="ACTIVE">
                              {t("system.organizations.statusActive")}
                            </SelectItem>
                            <SelectItem value="SUSPENDED">
                              {t("system.organizations.statusSuspended")}
                            </SelectItem>
                            <SelectItem value="PENDING">
                              {t("system.organizations.statusPending")}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </Field>
                </Section>
              </TabsContent>

              {/* TAB 2: BRANDING */}
              <TabsContent value="branding" className="space-y-6 m-0">
                <Section title={t("system.form.secLoginImage")}>
                  <UploadStub
                    helper={t("system.form.uploadHelpLogin")}
                    dropLabel={t("system.form.uploadDropOrClick")}
                  />
                  <div className="text-center text-xs text-slate-500">{t("system.form.or")}</div>
                  <Field label={t("system.form.lblImageUrl")}>
                    <Input
                      placeholder="https://..."
                      {...form.register("loginImageUrl")}
                      className="bg-slate-900 border-slate-700"
                    />
                  </Field>
                  {values.loginImageUrl && (
                    <div className="mt-2">
                      <div className="text-xs text-slate-400 mb-1">{t("system.form.preview")}</div>
                      <img
                        src={values.loginImageUrl}
                        alt={t("system.form.preview")}
                        className="h-40 w-30 rounded-md object-cover border border-slate-700"
                        style={{ width: 120, height: 160 }}
                      />
                    </div>
                  )}
                </Section>

                <Section title={t("system.form.secLogo")}>
                  <UploadStub
                    helper={t("system.form.uploadHelpLogo")}
                    dropLabel={t("system.form.uploadDropOrClick")}
                  />
                  <div className="text-center text-xs text-slate-500">{t("system.form.or")}</div>
                  <Field label={t("system.form.lblLogoUrl")}>
                    <Input
                      placeholder="https://..."
                      {...form.register("logoUrl")}
                      className="bg-slate-900 border-slate-700"
                    />
                  </Field>
                  <div className="mt-2 rounded-md bg-slate-900 border border-slate-700 p-4">
                    <div className="text-xs text-slate-400 mb-2">
                      {t("system.form.livePreview")}
                    </div>
                    <LogoBrand
                      size="md"
                      showName
                      branding={{
                        organizationId: "preview",
                        slug: values.subdomain || "preview",
                        organizationName: values.name || "Organization",
                        logoUrl: values.logoUrl || null,
                        logoAltText: values.name || "Organization",
                        loginImageUrl: "",
                        loginImageAlt: "",
                        tagline: values.tagline || "",
                        primaryColor: values.primaryColor || "#4F46E5",
                        faviconUrl: null,
                      }}
                    />
                  </div>
                </Section>

                <Section title={t("system.form.secTagline")}>
                  <Field label={t("system.form.lblTagline")} error={tr(errors.tagline?.message)}>
                    <Input
                      maxLength={80}
                      placeholder={t("system.form.taglinePlaceholder")}
                      {...form.register("tagline")}
                      className="bg-slate-900 border-slate-700"
                    />
                    <p className="mt-1 text-xs text-slate-500 text-right">
                      {(values.tagline || "").length} / 80
                    </p>
                  </Field>
                  <Field
                    label={t("system.form.lblPrimaryColor")}
                    error={tr(errors.primaryColor?.message)}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={values.primaryColor || "#4F46E5"}
                        onChange={(e) =>
                          form.setValue("primaryColor", e.target.value.toUpperCase())
                        }
                        className="h-9 w-12 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                      />
                      <Input
                        value={values.primaryColor || ""}
                        onChange={(e) => form.setValue("primaryColor", e.target.value)}
                        className="bg-slate-900 border-slate-700 font-mono"
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {BRAND_COLOR_PRESETS.map((p) => (
                        <button
                          type="button"
                          key={p.value}
                          onClick={() => form.setValue("primaryColor", p.value)}
                          className={cn(
                            "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                            values.primaryColor === p.value
                              ? "border-slate-300 text-slate-100"
                              : "border-slate-700 text-slate-400 hover:text-slate-200",
                          )}
                        >
                          <span className="h-3 w-3 rounded-full" style={{ background: p.value }} />
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </Field>
                </Section>
              </TabsContent>

              {/* TAB 3: SUPER USER */}
              <TabsContent value="superUser" className="space-y-6 m-0">
                <Section
                  title={
                    isEdit && organization?.superUser
                      ? t("system.form.secChangeSU")
                      : t("system.form.secAssignSU")
                  }
                >
                  <Controller
                    name="superUserMode"
                    control={form.control}
                    render={({ field }) => (
                      <RadioGroup
                        value={field.value}
                        onValueChange={field.onChange}
                        className="grid grid-cols-2 gap-2"
                      >
                        {(
                          [
                            { v: "assign", l: t("system.form.modeAssign") },
                            { v: "create", l: t("system.form.modeCreate") },
                          ] as const
                        ).map((o) => (
                          <label
                            key={o.v}
                            className={cn(
                              "flex cursor-pointer items-center gap-2 rounded-md border p-3 transition-colors",
                              field.value === o.v
                                ? "border-indigo-500 bg-indigo-500/10"
                                : "border-slate-700 bg-slate-900 hover:border-slate-600",
                            )}
                          >
                            <RadioGroupItem value={o.v} className="border-slate-500" />
                            <span className="text-sm text-slate-200">{o.l}</span>
                          </label>
                        ))}
                      </RadioGroup>
                    )}
                  />

                  {values.superUserMode === "assign" && (
                    <Field
                      label={t("system.form.lblSearchUser")}
                      error={tr(errors.superUserExistingEmail?.message)}
                    >
                      <Input
                        placeholder="user@example.com"
                        {...form.register("superUserExistingEmail")}
                        className="bg-slate-900 border-slate-700"
                      />
                      <p className="mt-1 text-xs text-slate-500">{t("system.form.assignHint")}</p>
                    </Field>
                  )}

                  {values.superUserMode === "create" && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <Field
                          label={t("system.form.lblFirstName")}
                          error={tr(errors.superUserFirstName?.message)}
                        >
                          <Input
                            {...form.register("superUserFirstName")}
                            className="bg-slate-900 border-slate-700"
                          />
                        </Field>
                        <Field
                          label={t("system.form.lblLastName")}
                          error={tr(errors.superUserLastName?.message)}
                        >
                          <Input
                            {...form.register("superUserLastName")}
                            className="bg-slate-900 border-slate-700"
                          />
                        </Field>
                      </div>
                      <Field
                        label={t("system.form.lblSuEmail")}
                        error={tr(errors.superUserEmail?.message)}
                      >
                        <Input
                          type="email"
                          {...form.register("superUserEmail")}
                          className="bg-slate-900 border-slate-700"
                        />
                      </Field>
                      <Field
                        label={t("system.form.lblTempPwd")}
                        error={tr(errors.superUserTempPassword?.message)}
                      >
                        <div className="relative">
                          <Input
                            type={showPwd ? "text" : "password"}
                            {...form.register("superUserTempPassword")}
                            className="bg-slate-900 border-slate-700 pr-9"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPwd((s) => !s)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                            aria-label={
                              showPwd ? t("common.hidePassword") : t("common.showPassword")
                            }
                          >
                            {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {t("system.form.tempPwdHint")}
                        </p>
                      </Field>
                      <Field
                        label={t("system.form.lblConfirmPwd")}
                        error={tr(errors.superUserTempPasswordConfirm?.message)}
                      >
                        <Input
                          type={showPwd ? "text" : "password"}
                          {...form.register("superUserTempPasswordConfirm")}
                          className="bg-slate-900 border-slate-700"
                        />
                      </Field>
                      <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        <div>{t("system.form.suRoleHint")}</div>
                      </div>
                    </div>
                  )}
                </Section>

                {isEdit && organization?.superUser && (
                  <Section title={t("system.form.secCurrentSU")}>
                    <div className="rounded-md border border-slate-700 bg-slate-900 p-4">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-10 w-10">
                          <AvatarFallback className="bg-indigo-500/20 text-indigo-300">
                            {organization.superUser.avatarInitials}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="text-sm font-medium text-slate-100">
                            {organization.superUser.firstName} {organization.superUser.lastName}
                          </div>
                          <div className="text-xs text-slate-400">
                            {organization.superUser.email}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1">
                            {t("system.form.assignedSince", {
                              date: organization.superUser.assignedSince,
                            })}
                          </div>
                        </div>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                          onClick={() =>
                            toast.success(
                              t("system.form.resetSentToast", {
                                email: organization.superUser!.email,
                              }),
                            )
                          }
                        >
                          {t("system.form.resetPwd")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                          onClick={() => form.setValue("superUserMode", "create")}
                        >
                          {t("system.form.replaceSU")}
                        </Button>
                      </div>
                    </div>
                  </Section>
                )}
              </TabsContent>

              {/* TAB 4: LIMITS & BILLING */}
              <TabsContent value="limits" className="space-y-6 m-0">
                <Section title={t("system.form.secUserLimits")}>
                  {organization && (
                    <div>
                      <div className="mb-1.5 flex justify-between text-xs text-slate-400">
                        <span>{t("system.form.currentUsers")}</span>
                        <span>
                          {organization.totalUsers} /{" "}
                          {Number(values.maxUsers) || organization.maxUsers}
                        </span>
                      </div>
                      <Progress
                        value={Math.min(
                          100,
                          (organization.totalUsers /
                            (Number(values.maxUsers) || organization.maxUsers)) *
                            100,
                        )}
                        className="h-2 bg-slate-800"
                      />
                    </div>
                  )}
                  <Field label={t("system.form.lblMaxUsers")} error={tr(errors.maxUsers?.message)}>
                    <Input
                      type="number"
                      min={1}
                      {...form.register("maxUsers")}
                      className="bg-slate-900 border-slate-700"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      {t("system.form.maxUsersHelpAdmin")}
                    </p>
                  </Field>
                  <Field label={t("system.form.lblMaxProps")}>
                    <Input
                      type="number"
                      {...form.register("maxProperties")}
                      className="bg-slate-900 border-slate-700"
                    />
                    <p className="mt-1 text-xs text-slate-500">{t("system.form.unlimitedHelp")}</p>
                  </Field>
                  <Field label={t("system.form.lblMaxListings")}>
                    <Input
                      type="number"
                      min={1}
                      {...form.register("maxListingsPerProperty")}
                      className="bg-slate-900 border-slate-700"
                    />
                  </Field>
                </Section>

                <Section title={t("system.form.secBilling")}>
                  <Field
                    label={t("system.form.lblBillingEmail")}
                    error={tr(errors.billingEmail?.message)}
                  >
                    <Input
                      type="email"
                      {...form.register("billingEmail")}
                      className="bg-slate-900 border-slate-700"
                    />
                  </Field>
                  <Field
                    label={t("system.form.lblRenewal")}
                    error={tr(errors.renewalDate?.message)}
                  >
                    <Controller
                      name="renewalDate"
                      control={form.control}
                      render={({ field }) => (
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              className={cn(
                                "w-full justify-start text-left font-normal bg-slate-900 border-slate-700 hover:bg-slate-800 text-slate-100",
                                !field.value && "text-slate-500",
                              )}
                            >
                              <CalendarIcon className="mr-2 h-4 w-4" />
                              {field.value
                                ? format(new Date(field.value), "PPP")
                                : t("system.form.pickDate")}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={field.value ? new Date(field.value) : undefined}
                              onSelect={(d) => d && field.onChange(format(d, "yyyy-MM-dd"))}
                              initialFocus
                              className={cn("p-3 pointer-events-auto")}
                            />
                          </PopoverContent>
                        </Popover>
                      )}
                    />
                  </Field>
                  <Field label={t("system.form.lblBillingStatus")}>
                    <Controller
                      name="billingStatus"
                      control={form.control}
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger className="bg-slate-900 border-slate-700">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="UP_TO_DATE">
                              {t("system.form.billingUpToDate")}
                            </SelectItem>
                            <SelectItem value="OVERDUE">
                              {t("system.form.billingOverdue")}
                            </SelectItem>
                            <SelectItem value="SUSPENDED">
                              {t("system.form.billingSuspended")}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </Field>
                  <Field
                    label={t("system.form.lblNotes")}
                    error={tr(errors.internalNotes?.message)}
                  >
                    <Textarea
                      rows={4}
                      maxLength={500}
                      {...form.register("internalNotes")}
                      placeholder={t("system.form.notesPlaceholder")}
                      className="bg-slate-900 border-slate-700 resize-none"
                    />
                    <p className="mt-1 text-xs text-slate-500 text-right">
                      {(values.internalNotes || "").length} / 500
                    </p>
                  </Field>
                </Section>
              </TabsContent>
            </div>
          </Tabs>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 border-t border-slate-800 bg-slate-950 px-6 py-3 shrink-0">
            <div className="text-xs text-slate-500">{t("system.form.requiredFields")}</div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
              >
                {t("common.cancel")}
              </Button>
              <Button type="submit" className="bg-indigo-600 text-white hover:bg-indigo-700">
                {t("system.form.save")}
              </Button>
            </div>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/40 p-4">
      <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</div>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Label className="text-xs text-slate-300 mb-1.5 block">{label}</Label>
      {children}
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  );
}

function UploadStub({ helper, dropLabel }: { helper: string; dropLabel: string }) {
  return (
    <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-slate-700 bg-slate-900/50 p-6 text-center transition-colors hover:border-slate-600">
      <Upload className="h-5 w-5 text-slate-400" />
      <div className="text-sm text-slate-300">{dropLabel}</div>
      <div className="text-[11px] text-slate-500">{helper}</div>
      <input type="file" className="hidden" />
    </label>
  );
}

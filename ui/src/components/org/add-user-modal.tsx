import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Camera,
  Check,
  ClipboardList,
  Home,
  Loader2,
  Mail,
  Smartphone,
  User as UserIcon,
} from "lucide-react";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import { useAuth } from "@/lib/auth-context";
import { USE_MOCKS } from "@/lib/use-mocks";
import { isConflict, userLimitError } from "@/lib/api-errors";
import { userMutationErrorMessage } from "@/lib/user-list";
import { useOrganizationLimits } from "@/hooks/use-organization-limits";
import {
  useDeactivateUser,
  useInviteUser,
  useUpdateUser,
  useUpdateUserRole,
} from "@/hooks/queries/use-users";
import type { UpdateUserDto, User } from "@/types/user.types";
import type { Role } from "@/lib/roles";

const SELECTABLE_ROLES = ["PUBLISHING_MANAGER", "AGENT", "OWNER"] as const;
type SelectableRole = (typeof SELECTABLE_ROLES)[number];

const isSelectableRole = (role: Role): role is SelectableRole =>
  (SELECTABLE_ROLES as readonly Role[]).includes(role);
type MfaMethod = "email" | "phone";

const ROMANIAN_PHONE = /^(\+40\d{9}|07\d{8})$/;

const schema = z.object({
  avatar: z.string().optional(),
  firstName: z
    .string()
    .trim()
    .min(2, { message: "First name must be at least 2 characters." })
    .max(50, { message: "First name must be less than 50 characters." }),
  lastName: z
    .string()
    .trim()
    .min(2, { message: "Last name must be at least 2 characters." })
    .max(50, { message: "Last name must be less than 50 characters." }),
  email: z.string().trim().email({ message: "Please enter a valid email address." }),
  phone: z
    .string()
    .trim()
    .min(1, { message: "Phone number is required." })
    .refine((v) => ROMANIAN_PHONE.test(v.replace(/\s+/g, "")), {
      message: "Please enter a valid phone number.",
    }),
  // Any role passes, so editing e.g. an ORG_ADMIN keeps the role; the picker only offers
  // SELECTABLE_ROLES (a new user must pick one of them).
  role: z.enum(
    ["PUBLISHING_MANAGER", "AGENT", "OWNER", "ORG_ADMIN", "SYSTEM_ADMINISTRATOR", "DEVELOPER"],
    { message: "Please select a role" },
  ),
  mfaMethod: z.enum(["email", "phone"]).optional(),
});

type FormValues = z.infer<typeof schema>;

/** Phone and MFA method as `PATCH /users/:id` takes them (an unset MFA method is left as is). */
function contactFields(values: FormValues): UpdateUserDto {
  return {
    phone: values.phone.trim() || null,
    ...(values.mfaMethod ? { mfaMethod: values.mfaMethod } : {}),
  };
}

const PRESET_COLORS = [
  "bg-indigo-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-sky-500",
  "bg-purple-500",
];

function hashColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return PRESET_COLORS[Math.abs(hash) % PRESET_COLORS.length];
}

interface RoleCard {
  id: SelectableRole;
  icon: typeof UserIcon;
  title: string;
  description: string;
}

const ROLE_CARDS: RoleCard[] = [
  {
    id: "PUBLISHING_MANAGER",
    icon: ClipboardList,
    title: "orgAdmin.addUser.roleManagerTitle",
    description: "orgAdmin.addUser.roleManagerDesc",
  },
  {
    id: "AGENT",
    icon: Home,
    title: "orgAdmin.addUser.roleAgentTitle",
    description: "orgAdmin.addUser.roleAgentDesc",
  },
  {
    id: "OWNER",
    icon: UserIcon,
    title: "orgAdmin.addUser.roleOwnerTitle",
    description: "orgAdmin.addUser.roleOwnerDesc",
  },
];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUserAdded?: (userId: string) => void;
  /** When provided, the modal switches to edit mode. */
  user?: User | null;
  onUserUpdated?: (userId: string) => void;
}

export function AddUserModal({ open, onOpenChange, onUserAdded, user, onUserUpdated }: Props) {
  const isEdit = !!user;
  // An existing user outside the picker's roles (e.g. ORG_ADMIN) keeps their role.
  const roleLocked = !!user && !isSelectableRole(user.role);
  const { t } = useTranslation();
  const { organization } = useAuth();
  const limits = useOrganizationLimits();
  const inviteUser = useInviteUser();
  const updateUser = useUpdateUser();
  const updateUserRole = useUpdateUserRole();
  const toggleStatus = useDeactivateUser();
  const orgId = organization!.id;
  const orgName = organization?.name ?? "";

  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    setError,
    clearErrors,
    trigger,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onBlur",
    defaultValues: {
      avatar: undefined,
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      // role intentionally undefined so user must pick one
      role: undefined as unknown as SelectableRole,
      mfaMethod: undefined,
    },
  });

  const firstName = watch("firstName") ?? "";
  const lastName = watch("lastName") ?? "";
  const selectedRole = watch("role");
  const selectedMfa = watch("mfaMethod");
  const phoneValue = watch("phone") ?? "";

  const initials = useMemo(() => {
    const f = (firstName.trim()[0] ?? "").toUpperCase();
    const l = (lastName.trim()[0] ?? "").toUpperCase();
    return f + l;
  }, [firstName, lastName]);

  const initialsColor = useMemo(
    () => hashColor(`${firstName}${lastName}` || "?"),
    [firstName, lastName],
  );

  const remaining = limits.remainingSlots;
  const subtitleColor =
    remaining <= 10 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground";

  void phoneValue;

  const submitting =
    inviteUser.isPending ||
    updateUser.isPending ||
    updateUserRole.isPending ||
    toggleStatus.isPending;

  const resetAll = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setAvatarPreview(null);
    setAvatarError(null);
    setEmailError(null);
    reset();
  };

  useEffect(() => {
    if (!open) {
      resetAll();
      return;
    }
    if (user) {
      reset({
        avatar: user.avatarUrl ?? undefined,
        firstName: user.firstName ?? user.name.split(" ")[0] ?? "",
        lastName: user.lastName ?? user.name.split(" ").slice(1).join(" ") ?? "",
        email: user.email,
        phone: user.phone ?? "",
        role: user.role,
        mfaMethod: user.mfaMethod,
      });
      setAvatarPreview(user.avatarUrl ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user]);

  const handleClose = () => {
    onOpenChange(false);
  };

  const handlePickAvatar = () => fileInputRef.current?.click();

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setAvatarError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/gif"].includes(file.type)) {
      setAvatarError(t("orgAdmin.addUser.photoSizeError"));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError(t("orgAdmin.addUser.photoSizeError"));
      return;
    }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setAvatarPreview(url);
    setValue("avatar", url, { shouldDirty: true });
    e.target.value = "";
  };

  const handleRemoveAvatar = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setAvatarPreview(null);
    setValue("avatar", undefined, { shouldDirty: true });
  };

  const showEmailError = (msg: string) => {
    setEmailError(msg);
    setError("email", { type: "duplicate", message: msg });
    triggerShake();
  };

  const saveEdit = async (target: User, values: FormValues, fullName: string) => {
    await updateUser.mutateAsync({
      id: target.id,
      data: { name: fullName, ...contactFields(values) },
    });
    if (values.role !== target.role) {
      await updateUserRole.mutateAsync({ id: target.id, role: values.role });
    }
    toast.success(t("orgAdmin.addUser.userUpdated", { name: fullName }));
    onUserUpdated?.(target.id);
    onOpenChange(false);
  };

  const invite = async (values: FormValues, fullName: string) => {
    let created: User;
    try {
      created = await inviteUser.mutateAsync({
        name: fullName,
        email: values.email.trim(),
        role: values.role,
        organization_id: orgId,
      });
    } catch (err) {
      // 409: the email is already registered — show it on the field and keep the modal open.
      if (isConflict(err)) {
        showEmailError(t("orgAdmin.addUser.emailDuplicate"));
        return;
      }
      throw err;
    }
    // The invite endpoint takes no phone / MFA: store them on the new user. The invite
    // itself already succeeded, so a failure here only warns (a retry would be a 409).
    try {
      await updateUser.mutateAsync({ id: created.id, data: contactFields(values) });
    } catch {
      toast.warning(t("orgAdmin.addUser.contactNotSaved"));
    }
    toast.success(
      t("orgAdmin.addUser.successToast", { name: fullName, org: orgName, email: created.email }),
      { duration: 5000 },
    );
    onUserAdded?.(created.id);
    onOpenChange(false);
  };

  const onValid = async (values: FormValues) => {
    setEmailError(null);
    const fullName = `${values.firstName.trim()} ${values.lastName.trim()}`;
    try {
      if (isEdit && user) await saveEdit(user, values, fullName);
      else await invite(values, fullName);
    } catch (err) {
      // USER_LIMIT_REACHED also refreshes the limits (the mutation hooks invalidate them).
      toast.error(userMutationErrorMessage(err, t));
      if (!userLimitError(err)) triggerShake();
    }
  };

  const handleDeactivate = async () => {
    if (!user) return;
    try {
      await toggleStatus.mutateAsync(user.id);
      toast.success(
        user.status === "INACTIVE"
          ? t("orgAdmin.users.toastActivated")
          : t("orgAdmin.users.toastDeactivated"),
      );
      onUserUpdated?.(user.id);
      onOpenChange(false);
    } catch (err) {
      toast.error(userMutationErrorMessage(err, t));
    }
  };

  const triggerShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 400);
  };

  const onInvalid = () => {
    triggerShake();
    // Scroll to first error inside dialog
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(
        "[data-add-user-modal] [data-field-error='true']",
      );
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) handleClose();
        else onOpenChange(true);
      }}
    >
      <DialogContent
        data-add-user-modal
        className="sm:max-w-lg p-0 overflow-hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <form onSubmit={handleSubmit(onValid, onInvalid)} className="flex max-h-[90vh] flex-col">
          {/* Header */}
          <div className="border-b px-6 py-4">
            <h2 className="text-lg font-semibold leading-none tracking-tight">
              {isEdit
                ? t("orgAdmin.addUser.editTitle", { name: user?.name ?? "" })
                : t("orgAdmin.addUser.title")}
            </h2>
            {!isEdit && (
              <p className={cn("mt-1.5 text-sm", subtitleColor)}>
                {t("orgAdmin.addUser.subtitle", { remaining })}
              </p>
            )}
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {/* Profile picture — a local preview only (demo mode); no avatar write path yet */}
            {USE_MOCKS && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <Label>{t("orgAdmin.addUser.profilePicture")}</Label>
                  <Badge variant="secondary" className="text-[10px] uppercase">
                    {t("orgAdmin.addUser.optional")}
                  </Badge>
                </div>
                <div className="flex flex-col items-center gap-3 rounded-md border border-dashed bg-muted/30 p-5">
                  <div
                    className={cn(
                      "flex h-[120px] w-[120px] items-center justify-center overflow-hidden rounded-full text-3xl font-semibold text-white",
                      avatarPreview ? "bg-muted" : initials ? initialsColor : "bg-gray-300",
                    )}
                  >
                    {avatarPreview ? (
                      <img
                        src={avatarPreview}
                        alt={t("orgAdmin.addUser.avatarAlt")}
                        className="h-full w-full object-cover"
                      />
                    ) : initials ? (
                      <span>{initials}</span>
                    ) : (
                      <span className="text-white">?</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={handlePickAvatar}>
                      <Camera className="h-4 w-4" />
                      {t("orgAdmin.addUser.uploadPhoto")}
                    </Button>
                    {avatarPreview && (
                      <Button type="button" variant="ghost" size="sm" onClick={handleRemoveAvatar}>
                        {t("orgAdmin.addUser.removePhoto")}
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("orgAdmin.addUser.photoHelper")}
                  </p>
                  {avatarError && <p className="text-xs text-red-600">{avatarError}</p>}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/gif"
                    className="hidden"
                    onChange={handleFile}
                  />
                </div>
              </section>
            )}

            {/* Personal info */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5" data-field-error={!!errors.firstName}>
                <Label htmlFor="firstName">
                  {t("orgAdmin.addUser.firstName")} <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="firstName"
                  placeholder={t("orgAdmin.addUser.firstNamePlaceholder")}
                  {...register("firstName")}
                  className={cn(errors.firstName && "border-red-500")}
                />
                {errors.firstName && (
                  <p className="text-xs text-red-600">{errors.firstName.message}</p>
                )}
              </div>
              <div className="space-y-1.5" data-field-error={!!errors.lastName}>
                <Label htmlFor="lastName">
                  {t("orgAdmin.addUser.lastName")} <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="lastName"
                  placeholder={t("orgAdmin.addUser.lastNamePlaceholder")}
                  {...register("lastName")}
                  className={cn(errors.lastName && "border-red-500")}
                />
                {errors.lastName && (
                  <p className="text-xs text-red-600">{errors.lastName.message}</p>
                )}
              </div>
            </section>

            {/* Contact */}
            <section className="space-y-4">
              <div className="space-y-1.5" data-field-error={!!errors.email || !!emailError}>
                <Label htmlFor="email">
                  {t("orgAdmin.addUser.emailAddress")} <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder={t("orgAdmin.addUser.emailPlaceholder")}
                  readOnly={isEdit}
                  {...register("email", {
                    onChange: () => {
                      if (emailError) {
                        setEmailError(null);
                        clearErrors("email");
                      }
                    },
                  })}
                  className={cn(
                    (errors.email || emailError) && "border-red-500",
                    isEdit && "bg-muted/50",
                  )}
                />
                {(errors.email?.message || emailError) && (
                  <p className="text-xs text-red-600">{emailError ?? errors.email?.message}</p>
                )}
              </div>
              <div className="space-y-1.5" data-field-error={!!errors.phone}>
                <Label htmlFor="phone">
                  {t("orgAdmin.addUser.phoneNumber")} <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="phone"
                  placeholder={t("orgAdmin.addUser.phonePlaceholder")}
                  {...register("phone", {
                    onChange: () => {
                      if (selectedMfa === "phone") trigger("phone");
                    },
                  })}
                  className={cn(errors.phone && "border-red-500")}
                />
                {errors.phone && <p className="text-xs text-red-600">{errors.phone.message}</p>}
              </div>
            </section>

            {/* Role */}
            <section className="space-y-3" data-field-error={!!errors.role}>
              <div>
                <Label>
                  {t("orgAdmin.addUser.role")} <span className="text-red-500">*</span>
                </Label>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("orgAdmin.addUser.roleDescription", { orgName })}
                </p>
              </div>
              {roleLocked ? (
                <Badge variant="outline" className="font-medium">
                  {t(`roles.${user.role}`)}
                </Badge>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {ROLE_CARDS.map((card) => {
                    const Icon = card.icon;
                    const isSelected = selectedRole === card.id;
                    return (
                      <button
                        type="button"
                        key={card.id}
                        onClick={() => {
                          setValue("role", card.id, { shouldValidate: true });
                          clearErrors("role");
                        }}
                        className={cn(
                          "relative rounded-lg border p-4 text-left transition-all",
                          isSelected
                            ? "border-2 border-indigo-500 bg-indigo-50 dark:bg-indigo-950/30"
                            : "border-border hover:border-foreground/30",
                        )}
                      >
                        {isSelected && (
                          <span className="absolute right-2 top-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-white">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                        <div className="flex items-center gap-2">
                          <Icon className="h-4 w-4 text-indigo-600" />
                          <span className="font-medium text-sm">{t(card.title)}</span>
                        </div>
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          {t(card.description)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
              {errors.role && (
                <p className="text-xs text-red-600">{t("orgAdmin.addUser.roleRequired")}</p>
              )}
              <p className="text-xs text-muted-foreground">{t("orgAdmin.addUser.orgAdminNote")}</p>
            </section>

            {/* MFA */}
            <section className="space-y-3">
              <div>
                <Label>{t("orgAdmin.addUser.mfaTitle")}</Label>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("orgAdmin.addUser.mfaDescription")}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  {
                    id: "email" as MfaMethod,
                    icon: Mail,
                    title: t("orgAdmin.addUser.mfaEmail"),
                    description: t("orgAdmin.addUser.mfaEmailDescription"),
                  },
                  {
                    id: "phone" as MfaMethod,
                    icon: Smartphone,
                    title: t("orgAdmin.addUser.mfaPhone"),
                    description: t("orgAdmin.addUser.mfaPhoneDescription"),
                  },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const isSelected = selectedMfa === opt.id;
                  return (
                    <button
                      type="button"
                      key={opt.id}
                      onClick={() => {
                        if (isSelected) {
                          setValue("mfaMethod", undefined, { shouldValidate: true });
                        } else {
                          setValue("mfaMethod", opt.id, { shouldValidate: true });
                          if (opt.id === "phone") trigger("phone");
                        }
                      }}
                      className={cn(
                        "relative rounded-lg border p-4 text-left transition-all",
                        isSelected
                          ? "border-2 border-indigo-500 bg-indigo-50 dark:bg-indigo-950/30"
                          : "border-border hover:border-foreground/30",
                      )}
                    >
                      {isSelected && (
                        <span className="absolute right-2 top-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-white">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                      <div className="flex items-center gap-2">
                        <Icon className="h-4 w-4 text-indigo-600" />
                        <span className="font-medium text-sm">{opt.title}</span>
                      </div>
                      <p className="mt-1.5 text-xs text-muted-foreground">{opt.description}</p>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 border-t bg-background px-6 py-4">
            {isEdit ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleDeactivate()}
                disabled={submitting}
                className={
                  user?.status === "INACTIVE"
                    ? "border-green-300 text-green-700 hover:bg-green-50"
                    : "border-red-300 text-red-700 hover:bg-red-50"
                }
              >
                {user?.status === "INACTIVE"
                  ? t("orgAdmin.addUser.activateUser")
                  : t("orgAdmin.addUser.deactivateUser")}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                {t("orgAdmin.addUser.requiredFields")}
              </p>
            )}
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={handleClose} disabled={submitting}>
                {t("orgAdmin.addUser.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className={cn(
                  "bg-indigo-600 text-white hover:bg-indigo-700",
                  shake && "animate-shake",
                )}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {isEdit ? t("orgAdmin.addUser.saving") : t("orgAdmin.addUser.addingButton")}
                  </>
                ) : (
                  <>
                    {isEdit ? t("orgAdmin.addUser.saveChanges") : t("orgAdmin.addUser.addButton")}
                    {!isEdit && <span aria-hidden>→</span>}
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  User as UserIcon,
  Shield,
  Bell,
  Palette,
  Camera,
  Monitor,
  Smartphone,
  Check,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useTheme, type Theme } from "@/lib/theme-context";
import { useTranslation } from "react-i18next";
import { changeLanguage, APP_LANGUAGES } from "@/lib/change-language";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/shared/user-avatar";
import { useIsAvatarUploading, useUploadAvatar } from "@/hooks/queries/use-files";
import { fileErrorMessage } from "@/lib/mutation-errors";
import { acceptAttr } from "@/lib/upload-rules";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/settings/profile")({
  component: SettingsProfilePage,
});

type TabId = "profile" | "security" | "notifications" | "appearance";

const TABS: { id: TabId; icon: typeof UserIcon; labelKey: string }[] = [
  { id: "profile", icon: UserIcon, labelKey: "settings.profile" },
  { id: "security", icon: Shield, labelKey: "settings.security" },
  { id: "notifications", icon: Bell, labelKey: "settings.notifications" },
  { id: "appearance", icon: Palette, labelKey: "settings.appearanceTab" },
];

function SettingsProfilePage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabId>("profile");

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("settings.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("settings.subtitle")}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6">
        <nav className="space-y-1">
          {TABS.map((it) => {
            const Icon = it.icon;
            const active = tab === it.id;
            return (
              <button
                key={it.id}
                onClick={() => setTab(it.id)}
                className={cn(
                  "w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors text-left",
                  active
                    ? "bg-accent text-accent-foreground font-medium"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                {t(it.labelKey)}
              </button>
            );
          })}
        </nav>

        <div className="min-w-0">
          {tab === "profile" && <ProfileTab />}
          {tab === "security" && <SecurityTab />}
          {tab === "notifications" && <NotificationsTab />}
          {tab === "appearance" && <AppearanceTab />}
        </div>
      </div>
    </div>
  );
}

function ProfileTab() {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const [firstName, setFirstName] = useState(currentUser.name.split(" ")[0] ?? "");
  const [lastName, setLastName] = useState(currentUser.name.split(" ").slice(1).join(" "));
  const [phone, setPhone] = useState("+40 720 123 456");
  const [lang, setLang] = useState("ro");
  const [tz, setTz] = useState("Europe/Bucharest");
  const uploadAvatar = useUploadAvatar();
  // From the mutation cache: still shown after a tab switch remounts this tab.
  const avatarUploading = useIsAvatarUploading(currentUser.id);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const onPickAvatar = async (file: File | null) => {
    if (!file) return;
    try {
      // The service validates the file before any request (format / size → `UploadRejectedError`).
      await uploadAvatar.mutateAsync({ userId: currentUser.id, file });
      toast.success(t("settings.profileTab.photoUpdated"));
    } catch (err) {
      toast.error(fileErrorMessage(err, t));
    }
  };

  const handleSave = () => {
    if (!firstName.trim() || !lastName.trim()) {
      toast.error(t("settings.profileTab.namesRequired"));
      return;
    }
    toast.success(t("settings.profileTab.saved"));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.profileTab.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center gap-4">
          <div className="relative group">
            <UserAvatar
              user={currentUser}
              className="h-20 w-20"
              fallbackClassName="bg-primary text-primary-foreground text-lg"
            />
            <input
              ref={avatarInputRef}
              type="file"
              accept={acceptAttr("avatar")}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                // Reset so picking the same file again still fires `change`.
                e.target.value = "";
                void onPickAvatar(file);
              }}
            />
            {avatarUploading ? (
              <div
                role="status"
                aria-label={t("files.uploading")}
                className="absolute inset-0 rounded-full bg-black/50 text-white flex items-center justify-center"
              >
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="absolute inset-0 rounded-full bg-black/50 text-white text-xs font-medium flex flex-col items-center justify-center gap-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                <span>{t("settings.profileTab.changePhoto")}</span>
              </button>
            )}
          </div>
          <div>
            <div className="font-medium">{currentUser.name}</div>
            <div className="text-sm text-muted-foreground">{currentUser.email}</div>
          </div>
        </div>

        <Separator />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="firstName">{t("settings.firstName")}</Label>
            <Input
              id="firstName"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lastName">{t("settings.lastName")}</Label>
            <Input id="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </div>
          <div className="space-y-2 md:col-span-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="email">{t("auth.email")}</Label>
              <button
                type="button"
                onClick={() => toast(t("settings.profileTab.changeEmailMock"))}
                className="text-xs text-primary hover:underline cursor-pointer"
              >
                {t("settings.profileTab.changeEmail")}
              </button>
            </div>
            <Input id="email" value={currentUser.email} readOnly />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">{t("settings.profileTab.phone")}</Label>
            <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>{t("settings.profileTab.preferredLang")}</Label>
            <Select value={lang} onValueChange={setLang}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ro">{t("settings.profileTab.langRo")}</SelectItem>
                <SelectItem value="en">{t("settings.profileTab.langEn")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label>{t("settings.profileTab.timezone")}</Label>
            <Select value={tz} onValueChange={setTz}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Europe/Bucharest">Europe/Bucharest (GMT+2)</SelectItem>
                <SelectItem value="Europe/London">Europe/London (GMT+0)</SelectItem>
                <SelectItem value="Europe/Paris">Europe/Paris (GMT+1)</SelectItem>
                <SelectItem value="America/New_York">America/New_York (GMT-5)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex justify-end">
          <Button onClick={handleSave}>{t("settings.saveChanges")}</Button>
        </div>
      </CardContent>
    </Card>
  );
}

function passwordStrength(pw: string, t: (k: string) => string): { score: number; label: string } {
  let s = 0;
  if (pw.length >= 8) s += 25;
  if (/[A-Z]/.test(pw)) s += 25;
  if (/[0-9]/.test(pw)) s += 25;
  if (/[^A-Za-z0-9]/.test(pw)) s += 25;
  const label =
    s <= 25
      ? t("settings.securityTab.strengthWeak")
      : s <= 50
        ? t("settings.securityTab.strengthOk")
        : s <= 75
          ? t("settings.securityTab.strengthGood")
          : t("settings.securityTab.strengthStrong");
  return { score: s, label };
}

function SecurityTab() {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [twofa, setTwofa] = useState(false);
  const [code, setCode] = useState("");

  const strength = passwordStrength(next, t);

  const handlePwUpdate = () => {
    if (!current || !next) return toast.error(t("settings.securityTab.fillAll"));
    if (next !== confirm) return toast.error(t("settings.securityTab.noMatch"));
    if (strength.score < 50) return toast.error(t("settings.securityTab.tooWeak"));
    toast.success(t("settings.securityTab.updated"));
    setCurrent("");
    setNext("");
    setConfirm("");
  };

  const handle2faVerify = () => {
    if (code.length !== 6) return toast.error(t("settings.securityTab.enter6"));
    toast.success(t("settings.securityTab.twofaEnabled"));
  };

  const sessions = [
    {
      device: "MacBook Pro",
      browser: "Chrome 124",
      location: "București, RO",
      current: true,
      icon: Monitor,
    },
    {
      device: "iPhone 15",
      browser: "Safari Mobile",
      location: "Cluj-Napoca, RO",
      current: false,
      icon: Smartphone,
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.changePassword")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="current-pw">{t("settings.currentPassword")}</Label>
            <Input
              id="current-pw"
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-pw">{t("settings.newPassword")}</Label>
            <Input
              id="new-pw"
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
            {next && (
              <div className="space-y-1">
                <Progress value={strength.score} className="h-1.5" />
                <p className="text-xs text-muted-foreground">
                  {t("settings.securityTab.strengthLabel")}: {strength.label}
                </p>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-pw">{t("settings.confirmPassword")}</Label>
            <Input
              id="confirm-pw"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <div className="flex justify-end">
            <Button onClick={handlePwUpdate}>{t("settings.securityTab.updatePassword")}</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("settings.twoFactor")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Label>{t("settings.securityTab.enable2fa")}</Label>
              <p className="text-xs text-muted-foreground">
                {t("settings.securityTab.enable2faDesc")}
              </p>
            </div>
            <Switch checked={twofa} onCheckedChange={setTwofa} />
          </div>

          {twofa && (
            <div className="border-t pt-4 space-y-4">
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <div className="h-40 w-40 rounded-md border-2 border-dashed border-border bg-muted/30 grid place-items-center text-xs text-muted-foreground text-center p-2">
                  {t("settings.securityTab.qrMock")}
                  <br />
                  otpauth://totp/...
                </div>
                <div className="space-y-3 flex-1">
                  <p className="text-sm">{t("settings.securityTab.scanGoogle")}</p>
                  <div className="space-y-2">
                    <Label htmlFor="otp">{t("settings.securityTab.verifyCode")}</Label>
                    <Input
                      id="otp"
                      placeholder="123456"
                      maxLength={6}
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    />
                  </div>
                  <Button onClick={handle2faVerify} size="sm">
                    {t("settings.securityTab.verifyAndEnable")}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("settings.activeSessions")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {sessions.map((s, i) => {
            const Icon = s.icon;
            return (
              <div
                key={i}
                className="flex items-center justify-between gap-4 p-3 rounded-md border border-border"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-md bg-muted grid place-items-center shrink-0">
                    <Icon className="h-5 w-5 text-muted-foreground" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm">{s.device}</span>
                      {s.current && (
                        <Badge variant="secondary" className="text-xs">
                          {t("settings.securityTab.currentSessionBadge")}
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {s.browser} · {s.location}
                    </div>
                  </div>
                </div>
                {!s.current && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      toast.success(t("settings.securityTab.disconnected", { device: s.device }))
                    }
                  >
                    {t("settings.disconnect")}
                  </Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

const NOTIF_CATEGORIES = [
  {
    labelKey: "settings.notificationsTab.categories.listings",
    items: ["listing_approved", "listing_returned", "listing_published"],
  },
  {
    labelKey: "settings.notificationsTab.categories.bookings",
    items: ["booking_new", "booking_cancelled", "payout"],
  },
  {
    labelKey: "settings.notificationsTab.categories.account",
    items: ["security_alert", "weekly_digest"],
  },
];

function NotificationsTab() {
  const { t } = useTranslation();
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    NOTIF_CATEGORIES.forEach((c) => c.items.forEach((id) => (init[id] = true)));
    return init;
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.notificationsTab.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {NOTIF_CATEGORIES.map((cat) => (
          <div key={cat.labelKey} className="space-y-3">
            <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
              {t(cat.labelKey)}
            </h3>
            <div className="space-y-3">
              {cat.items.map((id) => (
                <div key={id} className="flex items-center justify-between gap-4">
                  <Label htmlFor={id} className="font-normal">
                    {t(`settings.notificationsTab.items.${id}`)}
                  </Label>
                  <Switch
                    id={id}
                    checked={prefs[id]}
                    onCheckedChange={(v) => setPrefs((p) => ({ ...p, [id]: v }))}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="flex justify-end pt-2 border-t">
          <Button onClick={() => toast.success(t("settings.notificationsTab.saved"))}>
            {t("settings.notificationsTab.save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

type TextSize = "sm" | "base" | "lg";

function AppearanceTab() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [size, setSize] = useState<TextSize>("base");

  useEffect(() => {
    const body = document.body;
    body.classList.remove("text-size-sm", "text-size-base", "text-size-lg");
    body.classList.add(`text-size-${size}`);
  }, [size]);

  const sliderToSize = (v: number): TextSize => (v === 0 ? "sm" : v === 2 ? "lg" : "base");
  const sizeToSlider = (s: TextSize) => (s === "sm" ? 0 : s === "lg" ? 2 : 1);

  const themeOptions = [
    { v: "light" as const, label: t("settings.appearance.light") },
    { v: "dark" as const, label: t("settings.appearance.dark") },
    { v: "system" as const, label: t("settings.appearance.system") },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.appearance.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-8">
        <div className="space-y-3">
          <Label>{t("settings.appearance.theme")}</Label>
          <RadioGroup
            value={theme}
            onValueChange={(v) => setTheme(v as Theme)}
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            {themeOptions.map((o) => (
              <Label
                key={o.v}
                htmlFor={`theme-${o.v}`}
                className={cn(
                  "flex items-center gap-3 p-3 rounded-md border cursor-pointer transition-colors",
                  theme === o.v
                    ? "border-primary bg-accent/50"
                    : "border-border hover:bg-accent/30",
                )}
              >
                <RadioGroupItem value={o.v} id={`theme-${o.v}`} />
                <span className="text-sm">{o.label}</span>
                {theme === o.v && <Check className="h-4 w-4 ml-auto text-primary" />}
              </Label>
            ))}
          </RadioGroup>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>{t("settings.appearance.fontSize")}</Label>
            <span className="text-xs text-muted-foreground">
              {size === "sm"
                ? t("settings.appearance.small")
                : size === "lg"
                  ? t("settings.appearance.large")
                  : t("settings.appearance.normal")}
            </span>
          </div>
          <Slider
            value={[sizeToSlider(size)]}
            min={0}
            max={2}
            step={1}
            onValueChange={([v]) => setSize(sliderToSize(v))}
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{t("settings.appearance.small")}</span>
            <span>{t("settings.appearance.normal")}</span>
            <span>{t("settings.appearance.large")}</span>
          </div>
          <div className="mt-4 p-4 rounded-md border bg-muted/20">
            <p
              className={cn(
                size === "sm" && "text-xs",
                size === "base" && "text-sm",
                size === "lg" && "text-base",
              )}
            >
              {t("settings.appearance.preview")}
            </p>
          </div>
        </div>

        <LanguageSection />
      </CardContent>
    </Card>
  );
}

function LanguageSection() {
  const { t, i18n } = useTranslation();
  const current = (i18n.language?.split("-")[0] as "en" | "ro") || "en";

  return (
    <div className="space-y-3 pt-2 border-t">
      <div>
        <Label className="text-base">{t("settings.appearance.language")}</Label>
        <p className="text-xs text-muted-foreground mt-1">
          {t("settings.appearance.languageDescription")}
        </p>
      </div>
      <RadioGroup
        value={current}
        onValueChange={(v) => {
          changeLanguage(v as "en" | "ro");
          toast.success(t("settings.appearance.languageSaved"));
        }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-3"
      >
        {APP_LANGUAGES.map((l) => (
          <Label
            key={l.code}
            htmlFor={`lang-${l.code}`}
            className={cn(
              "flex items-center gap-3 p-3 rounded-md border cursor-pointer transition-colors",
              current === l.code
                ? "border-primary bg-accent/50"
                : "border-border hover:bg-accent/30",
            )}
          >
            <RadioGroupItem value={l.code} id={`lang-${l.code}`} />
            <span className="text-sm">{l.label}</span>
            {current === l.code && <Check className="h-4 w-4 ml-auto text-primary" />}
          </Label>
        ))}
      </RadioGroup>
    </div>
  );
}

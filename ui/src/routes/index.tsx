import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useRole } from "@/lib/auth-context";
import { ROLES } from "@/lib/roles";
import { OwnerDashboard } from "@/components/dashboards/owner-dashboard";
import { AgentDashboard } from "@/components/dashboards/agent-dashboard";
import { PublishingManagerDashboard } from "@/components/dashboards/publishing-manager-dashboard";
import { SuperUserDashboard } from "@/components/dashboards/super-user-dashboard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Building2,
  CalendarDays,
  Wallet,
  ListChecks,
  CheckCircle2,
  Globe2,
  Users,
  ScrollText,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Role } from "@/lib/roles";

export const Route = createFileRoute("/")({
  component: Index,
});

interface Stat {
  key: string;
  value: string;
  icon: LucideIcon;
}

const STATS: Record<Role, Stat[]> = {
  OWNER: [
    { key: "s1", value: "4", icon: Building2 },
    { key: "s2", value: "27", icon: CalendarDays },
    { key: "s3", value: "18.420", icon: Wallet },
  ],
  AGENT: [
    { key: "s1", value: "6", icon: ListChecks },
    { key: "s2", value: "4 / 6", icon: CheckCircle2 },
    { key: "s3", value: "3", icon: Building2 },
  ],
  PUBLISHING_MANAGER: [
    { key: "s1", value: "8", icon: CheckCircle2 },
    { key: "s2", value: "42", icon: Globe2 },
    { key: "s3", value: "2", icon: ListChecks },
  ],
  ORG_ADMIN: [
    { key: "s1", value: "128", icon: Users },
    { key: "s2", value: "14", icon: Building2 },
    { key: "s3", value: "0", icon: ScrollText },
  ],
  DEVELOPER: [
    { key: "s1", value: "3.412", icon: ScrollText },
    { key: "s2", value: "184ms", icon: ListChecks },
    { key: "s3", value: "99.98%", icon: CheckCircle2 },
  ],
  SYSTEM_ADMINISTRATOR: [
    { key: "s1", value: "—", icon: Building2 },
    { key: "s2", value: "—", icon: Users },
    { key: "s3", value: "—", icon: ScrollText },
  ],
};

function Index() {
  const { t } = useTranslation();
  const { role } = useRole();
  const meta = ROLES[role];
  const stats = STATS[role];

  if (role === "OWNER") return <OwnerDashboard />;
  if (role === "AGENT") return <AgentDashboard />;
  if (role === "PUBLISHING_MANAGER") return <PublishingManagerDashboard />;
  if (role === "ORG_ADMIN") return <SuperUserDashboard />;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("indexDashboard.welcome", { name: meta.user.name.split(" ")[0] })}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {t("indexDashboard.viewing")}{" "}
            <span className="font-medium text-foreground">{t(`roles.${role}`)}</span>.
          </p>
        </div>
        <Badge variant="outline">{t("indexDashboard.mockup")}</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => {
          const Icon = s.icon;
          const label = t(`indexDashboard.stats.${role}.${s.key}.label`);
          const hint = t(`indexDashboard.stats.${role}.${s.key}.hint`);
          return (
            <Card key={s.key}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {label}
                </CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold text-foreground">
                  {s.value}
                </div>
                <p className="text-xs text-muted-foreground mt-1">{hint}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("indexDashboard.aboutRole")}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          {t(`roleDescriptions.${role}`, meta.description)}. {t("indexDashboard.aboutHint")}
        </CardContent>
      </Card>
    </div>
  );
}

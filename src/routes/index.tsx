import { createFileRoute } from "@tanstack/react-router";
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
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
}

const STATS: Record<Role, Stat[]> = {
  OWNER: [
    { label: "Proprietăți active", value: "4", hint: "Bucuresti, Brașov", icon: Building2 },
    { label: "Rezervări luna aceasta", value: "27", hint: "+12% vs luna trecută", icon: CalendarDays },
    { label: "Venit (RON)", value: "18.420", hint: "Net după comisioane", icon: Wallet },
  ],
  AGENT: [
    { label: "Anunțuri în lucru", value: "6", hint: "2 aproape gata", icon: ListChecks },
    { label: "Checklist complet", value: "4 / 6", hint: "Lipsesc fotografii", icon: CheckCircle2 },
    { label: "Trimise spre aprobare", value: "3", hint: "Așteaptă manager", icon: Building2 },
  ],
  PUBLISHING_MANAGER: [
    { label: "În așteptare", value: "8", hint: "De aprobat astăzi", icon: CheckCircle2 },
    { label: "Publicate pe OTA", value: "42", hint: "Booking, Airbnb", icon: Globe2 },
    { label: "Respinse", value: "2", hint: "Necesită corecții", icon: ListChecks },
  ],
  SUPER_USER: [
    { label: "Utilizatori activi", value: "128", hint: "Pe 14 organizații", icon: Users },
    { label: "Organizații", value: "14", hint: "+1 luna aceasta", icon: Building2 },
    { label: "Incidente", value: "0", hint: "Ultimele 7 zile", icon: ScrollText },
  ],
  DEVELOPER: [
    { label: "Loguri (24h)", value: "3.412", hint: "12 erori", icon: ScrollText },
    { label: "Latență medie API", value: "184ms", hint: "P95: 412ms", icon: ListChecks },
    { label: "Uptime", value: "99.98%", hint: "Ultimele 30 zile", icon: CheckCircle2 },
  ],
  SYSTEM_ADMINISTRATOR: [
    { label: "Organizații", value: "—", hint: "Vezi /system", icon: Building2 },
    { label: "Utilizatori platformă", value: "—", hint: "Vezi /system/users", icon: Users },
    { label: "Incidente sistem", value: "—", hint: "Vezi /system/security", icon: ScrollText },
  ],
};

function Index() {
  const { role } = useRole();
  const meta = ROLES[role];
  const stats = STATS[role];

  if (role === "OWNER") return <OwnerDashboard />;
  if (role === "AGENT") return <AgentDashboard />;
  if (role === "PUBLISHING_MANAGER") return <PublishingManagerDashboard />;
  if (role === "SUPER_USER") return <SuperUserDashboard />;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">

        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Bine ai venit, {meta.user.name.split(" ")[0]}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Vizualizezi panoul pentru rolul{" "}
            <span className="font-medium text-foreground">{meta.label}</span>.
          </p>
        </div>
        <Badge variant="outline">Mockup</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {s.label}
                </CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold text-foreground">
                  {s.value}
                </div>
                <p className="text-xs text-muted-foreground mt-1">{s.hint}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Despre acest rol</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          {meta.description}. Folosește comutatorul de roluri din bara de sus
          pentru a explora celelalte panouri.
        </CardContent>
      </Card>
    </div>
  );
}

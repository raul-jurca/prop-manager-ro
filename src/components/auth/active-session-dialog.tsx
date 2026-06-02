import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Clock,
  Loader2,
  LogIn,
  MapPin,
  Monitor,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatTimeAgo } from "@/lib/time-ago";
import type { ActiveSessionInfo } from "@/services/auth.service";

interface Props {
  open: boolean;
  session: ActiveSessionInfo | null;
  confirming: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ActiveSessionDialog({
  open,
  session,
  confirming,
  onCancel,
  onConfirm,
}: Props) {
  const { t } = useTranslation();
  if (!session) return null;

  return (
    <Dialog open={open}>
      <DialogContent
        className="sm:max-w-md [&>button[aria-label='Close']]:hidden [&>button:last-child]:hidden"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-left">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            {t("auth.activeSessionTitle")}
          </DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">
          {t("auth.activeSessionBody")}
        </p>

        <div className="rounded-md bg-muted/60 p-4 space-y-2.5 text-sm">
          <Row
            icon={<Monitor className="h-4 w-4 text-muted-foreground" />}
            label={t("auth.sessionDevice")}
            value={session.device}
          />
          <Row
            icon={<MapPin className="h-4 w-4 text-muted-foreground" />}
            label={t("auth.sessionLocation")}
            value={session.location}
          />
          <Row
            icon={<Clock className="h-4 w-4 text-muted-foreground" />}
            label={t("auth.sessionLastActive")}
            value={formatTimeAgo(session.lastActivity, t)}
          />
          <Row
            icon={<LogIn className="h-4 w-4 text-muted-foreground" />}
            label={t("auth.sessionSignedIn")}
            value={formatTimeAgo(session.loginAt, t)}
          />
        </div>

        <p className="text-sm text-muted-foreground text-center">
          {t("auth.activeSessionWarning")}
        </p>

        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={onCancel}
            disabled={confirming}
          >
            {t("auth.cancelLogin")}
          </Button>
          <Button
            type="button"
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
            onClick={onConfirm}
            disabled={confirming}
          >
            {confirming ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {t("auth.signingIn", "Signing in...")}
              </>
            ) : (
              t("auth.continueAndSignOut")
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Row({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5">{icon}</span>
      <div className="flex-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-xs uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
        <span className="text-sm font-medium text-foreground">{value}</span>
      </div>
    </div>
  );
}

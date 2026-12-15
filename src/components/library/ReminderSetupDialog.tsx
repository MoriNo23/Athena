"use client";

import { useState } from "react";
import { Bell, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useI18n } from "@/lib/i18n";
import { useSettings } from "@/lib/settings";
import {
  DEFAULT_REMINDER_TIME,
  dismissReminderPrompt,
  requestReminderPermission,
} from "@/lib/streak-reminder";

interface ReminderSetupDialogProps {
  open: boolean;
  /** Called when the user saves a time or chooses "not now". */
  onDone: () => void;
}

/**
 * First-run daily reading reminder: asks for the hour once and requests the
 * Android notification permission only when the user taps "Activate".
 */
export function ReminderSetupDialog({ open, onDone }: ReminderSetupDialogProps) {
  const { t } = useI18n();
  const setReading = useSettings((s) => s.setReading);
  const { toast } = useToast();
  const [time, setTime] = useState(DEFAULT_REMINDER_TIME);
  const [busy, setBusy] = useState(false);

  const finish = () => {
    dismissReminderPrompt();
    onDone();
  };

  const activate = async () => {
    if (!time || busy) return;
    setBusy(true);
    const granted = await requestReminderPermission();
    setBusy(false);
    if (!granted) {
      toast({ title: t("config.reminderDenied"), variant: "destructive" });
      return;
    }
    setReading({ streakReminderTime: time });
    finish();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) finish();
      }}
    >
      <DialogContent className="sm:max-w-md" data-testid="reminder-setup-dialog">
        <DialogHeader>
          <DialogTitle>{t("reminder.setupTitle")}</DialogTitle>
          <DialogDescription>{t("reminder.setupBody")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <Label htmlFor="reminder-setup-time">{t("reminder.setupTimeLabel")}</Label>
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center border border-border text-primary">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </span>
            <Input
              id="reminder-setup-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              disabled={busy}
              className="h-11 w-36 text-base tabular-nums"
              data-testid="reminder-setup-time"
            />
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{t("reminder.setupHint")}</p>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="ghost" onClick={finish} disabled={busy} data-testid="reminder-setup-skip">
            {t("reminder.setupSkip")}
          </Button>
          <Button onClick={() => void activate()} disabled={busy || !time} className="gap-2" data-testid="reminder-setup-save">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
            {t("reminder.setupSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

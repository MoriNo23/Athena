"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Check, Copy, RefreshCw, TriangleAlert, Wifi, WifiOff } from "lucide-react";

interface NetworkInfo {
  mode: string;
  lan: boolean;
  locked: boolean;
  open: boolean;
  port: number;
  urls: string[];
}

/**
 * Compact LAN feedback icon for the web shell: it reports whether this
 * computer's server is listening on the local network (and is reachable),
 * spins while checking, and opens the LAN connection panel where the phone
 * copy addresses live. The phone side shows the same kind of feedback while
 * it syncs with this server.
 */
export function LanStatusButton() {
  const { t } = useI18n();
  const [info, setInfo] = useState<NetworkInfo | null>(null);
  const [checking, setChecking] = useState(true);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const copiedTimer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/network", { cache: "no-store" });
      const data = (await res.json()) as NetworkInfo & { ok?: boolean };
      setInfo(res.ok && data.ok !== false ? data : null);
    } catch {
      setInfo(null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 30000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);
  useEffect(() => {
    return () => {
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    };
  }, []);

  const lanUp = Boolean(info?.urls?.length);
  const offline = !checking && !info;
  const statusText = checking
    ? t("lan.checking")
    : offline
      ? t("lan.offline")
      : lanUp
        ? t("lan.connected")
        : t("lan.localOnly");
  const StatusIcon = checking ? RefreshCw : offline ? TriangleAlert : lanUp ? Wifi : WifiOff;

  return (
    <>
      <Button
        variant="outline"
        size="icon"
        className="h-10 w-10"
        onClick={() => setOpen(true)}
        aria-label={t("lan.title")}
        title={statusText}
        data-testid="lan-status"
      >
        <StatusIcon
          className={cn(
            "h-4.5 w-4.5",
            checking && "animate-spin",
            offline
              ? "text-destructive"
              : lanUp
                ? "text-primary"
                : "text-muted-foreground"
          )}
        />
        <span className="sr-only">{statusText}</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg" data-testid="lan-dialog">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">{t("lan.title")}</DialogTitle>
            <DialogDescription>{t("lan.description")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2 text-sm">
            <div className="flex items-center gap-2 border-y border-border py-3">
              <StatusIcon
                className={cn(
                  "h-4 w-4 shrink-0",
                  checking && "animate-spin",
                  offline ? "text-destructive" : lanUp ? "text-primary" : "text-muted-foreground"
                )}
              />
              <span className="font-medium">{t("lan.status")}:</span>
              <span className="text-muted-foreground">{statusText}</span>
            </div>
            {info && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                <dt className="text-muted-foreground">{t("lan.mode")}</dt>
                <dd>{info.lan ? t("lan.modeLan") : t("lan.modeLocal")}</dd>
                <dt className="text-muted-foreground">{t("lan.lock")}</dt>
                <dd>{info.locked ? t("lan.locked") : t("lan.open")}</dd>
              </dl>
            )}
            <div className="grid gap-2">
              <p className="font-medium">{t("lan.urls")}</p>
              {lanUp ? (
                <ul className="grid gap-1">
                  {(info?.urls ?? []).map((url) => (
                    <li key={url} className="flex items-center justify-between gap-2 border border-border px-2 py-1.5">
                      <code className="min-w-0 truncate font-mono text-xs">{url}</code>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="tap-44 h-8 shrink-0 gap-1.5 px-2 text-xs"
                        onClick={async () => {
                          const clipboard = navigator.clipboard;
                          if (!clipboard?.writeText) return;
                          try {
                            await clipboard.writeText(url);
                          } catch {
                            return;
                          }
                          setCopied(url);
                          if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
                          copiedTimer.current = window.setTimeout(() => {
                            setCopied((current) => (current === url ? null : current));
                          }, 1600);
                        }}
                      >
                        {copied === url ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied === url ? t("lan.copied") : t("lan.copy")}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">{t("lan.noUrls")}</p>
              )}
              <p className="text-xs text-muted-foreground">{t("lan.hint")}</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="gap-2" onClick={() => void refresh()} disabled={checking}>
              <RefreshCw className={cn("h-4 w-4", checking && "animate-spin")} />
              {t("lan.refresh")}
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

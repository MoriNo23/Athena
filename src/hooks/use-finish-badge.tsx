"use client";

import { useCallback, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { BADGE_TIERS, type BookDTO } from "@/core/types";
import { useI18n, type Translator } from "@/lib/i18n";

interface FinishResponse {
  badge: { tier: number; readings: number; earnedAt: string } | null;
  first: boolean;
  reason?: string;
}

/** Tostadas de insignia: primera lectura vs. relectura que sube el tier */
function badgeToast(
  data: FinishResponse & { badge: NonNullable<FinishResponse["badge"]> },
  bookTitle: string,
  toast: ReturnType<typeof useToast>["toast"],
  onBookChange?: (book: BookDTO) => void,
  bookRef?: { current: BookDTO },
  t?: Translator
) {
  const tr = t ?? ((key: string) => key);
  const meta = BADGE_TIERS[data.badge.tier] ?? BADGE_TIERS[1];
  const tierLabel = tr(`badge.${meta.key}`);
  if (data.first) {
    toast({
      title: tr("fb.earnedTitle", { tier: tierLabel }),
      description: tr("fb.earnedBody", { title: bookTitle }),
      duration: 9000,
    });
  } else {
    toast({
      title: tr("fb.upgradedTitle", { tier: tierLabel }),
      description: tr("fb.upgradedBody", { n: data.badge.readings, title: bookTitle }),
      duration: 9000,
    });
  }
  onBookChange?.({
    ...(bookRef?.current ?? ({} as BookDTO)),
    finishedAt: new Date().toISOString(),
    readCount: data.badge.readings,
    badge: { tier: data.badge.tier, readings: data.badge.readings, earnedAt: data.badge.earnedAt },
  });
}

/**
 * Insignia: registro de lectura completada. Los saltos silenciosos (riel, sync,
 * peek) no cuentan: llegar a la última página debe ser navegando de verdad.
 * El cliente solo amortigua ráfagas (< 4 s); la ventana anti-duplicados
 * (< 2 min) la aplica el servidor.
 */
export type FinishBadgeInfo = {
  kind: "earned" | "upgraded" | "pending";
  tier: number;
  readings: number;
};

export function useFinishBadge(opts: {
  bookId: string;
  bookTitle: string;
  bookRef: { current: BookDTO };
  onBookChange?: (book: BookDTO) => void;
  /** pantalla de cierre persistente: el toast solo ya no es la celebración */
  onBadge?: (info: FinishBadgeInfo) => void;
}) {
  const { bookId, bookTitle, bookRef, onBookChange, onBadge } = opts;
  const { toast } = useToast();
  const { t } = useI18n();
  const lastFinishCallRef = useRef(0);

  const registerFinish = useCallback(async () => {
    const now = Date.now();
    if (now - lastFinishCallRef.current < 4000) return;
    lastFinishCallRef.current = now;
    // Lectura no registrada: se dice, con reintento (la hoja de cierre no aparece)
    const failToast = () =>
      toast({
        title: t("fb.failedTitle"),
        description: t("fb.failedBody"),
        variant: "destructive",
        duration: 10000,
        action: (
          <ToastAction
            altText={t("fb.retry")}
            onClick={() => {
              lastFinishCallRef.current = 0;
              void registerFinish();
            }}
          >
            {t("fb.retry")}
          </ToastAction>
        ),
      });
    try {
      const res = await fetch(`/api/books/${bookId}/finish`, { method: "POST" });
      if (!res.ok) {
        failToast();
        return;
      }
      const data = (await res.json()) as FinishResponse;
      if (data.reason === "missing-metadata") {
        // Solo la hoja persistente anuncia el pendiente: el toast duplicaba el mensaje
        onBadge?.({ kind: "pending", tier: 1, readings: 0 });
        return;
      }
      // "recent": lectura ya registrada hace menos de 2 min (recarga, doble
      // remontaje) — se ignora en silencio, sin tostada ni cambio de estado.
      if (!data.badge || data.reason === "recent") return;
      badgeToast(data as FinishResponse & { badge: NonNullable<FinishResponse["badge"]> }, bookTitle, toast, onBookChange, bookRef, t);
      onBadge?.({
        kind: data.first ? "earned" : "upgraded",
        tier: data.badge.tier,
        readings: data.badge.readings,
      });
    } catch {
      failToast();
    }
  }, [bookId, bookTitle, onBookChange, bookRef, toast, t, onBadge]);

  return { registerFinish };
}

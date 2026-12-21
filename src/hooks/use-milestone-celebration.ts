"use client";

import { useCallback, useEffect, useRef } from "react";
import confetti from "canvas-confetti";
import { useToast } from "@/hooks/use-toast";
import { useI18n, type Translator } from "@/lib/i18n";
import { milestonePages } from "@/core/reading";

/** Confeti dorado de la app: grande al terminar el libro, corto en hitos.
 *  El grande es una salva de tres tiempos — centro + dos cañones laterales —
 *  con la paleta de la casa (bronce/oro), no arcoíris genérico. */
export function fireConfetti(big = false) {
  const colors = ["#e0a94e", "#f2d49b", "#b58a3a", "#ffffff", "#8fbf9f"];
  const base = { colors, disableForReducedMotion: true, zIndex: 9999 };
  if (!big) {
    confetti({ ...base, particleCount: 55, spread: 62, startVelocity: 34, origin: { x: 0.5, y: 0.35 } });
    return;
  }
  confetti({ ...base, particleCount: 130, spread: 100, startVelocity: 46, gravity: 0.9, ticks: 230, origin: { x: 0.5, y: 0.3 } });
  window.setTimeout(
    () =>
      confetti({
        ...base,
        particleCount: 70,
        angle: 60,
        spread: 58,
        startVelocity: 52,
        gravity: 0.9,
        ticks: 210,
        origin: { x: 0, y: 0.75 },
      }),
    140
  );
  window.setTimeout(
    () =>
      confetti({
        ...base,
        particleCount: 70,
        angle: 120,
        spread: 58,
        startVelocity: 52,
        gravity: 0.9,
        ticks: 210,
        origin: { x: 1, y: 0.75 },
      }),
    280
  );
}

/** Tostada + confeti del hito alcanzado (última página = libro terminado) */
function celebrateMilestone(opts: {
  finished: boolean;
  page: number;
  numPages: number;
  segments: number;
  passedNow: number;
  bookTitle: string;
  toast: ReturnType<typeof useToast>["toast"];
  t: Translator;
}) {
  const { finished, page, numPages, segments, passedNow, t } = opts;
  if (finished) {
    // Sin toast: la hoja de cierre (insignia) es la confirmación tranquila;
    // aquí solo va la salva de confeti — una señal por cosa.
    fireConfetti(true);
    return;
  }
  fireConfetti(false);
  opts.toast({
    title: t("mile.milestoneTitle", { n: passedNow, m: segments }),
    description: t("mile.milestoneBody", { pct: Math.round((page / numPages) * 100), page }),
    duration: 5000,
  });
}

/**
 * Hitos del riel (individuales de este libro): alinea la marca máxima sin
 * celebrar nada retroactivo y celebra SOLO los hitos nuevos alcanzados
 * navegando de verdad (los saltos silenciosos solo alinean).
 */
export function useMilestoneCelebration(opts: {
  bookTotalPages: number;
  bookCurrentPage: number;
  numPages: number;
  segments: number;
  celebrate: boolean;
  bookTitle: string;
  onFinish: () => void;
}) {
  const { bookTotalPages, bookCurrentPage, numPages, segments, celebrate, bookTitle, onFinish } = opts;
  const { toast } = useToast();
  const { t } = useI18n();
  const maxHitRef = useRef(0);
  const finishedRef = useRef(false);

  // Inicializar hito máximo alcanzado (no celebrar hitos ya pasados)
  useEffect(() => {
    const bounds = milestonePages(bookTotalPages, segments);
    maxHitRef.current = bounds.filter((b) => bookCurrentPage >= b).length;
  }, [bookTotalPages, bookCurrentPage, segments]);

  const commit = useCallback(
    (page: number, silent: boolean) => {
      const bounds = milestonePages(numPages, segments);
      const passedNow = bounds.filter((b) => page >= b).length;
      if (silent) {
        // alinear la marca de hitos sin celebrar nada retroactivo
        maxHitRef.current = passedNow;
        return;
      }
      // última página navegando de verdad = lectura completada (insignia).
      // Una sola vez por apertura: en vista continua el scroll puede volver a
      // informar la última página varias veces.
      if (page >= numPages && !finishedRef.current) {
        finishedRef.current = true;
        onFinish();
      }
      if (passedNow > maxHitRef.current) {
        maxHitRef.current = passedNow;
        if (celebrate) {
          celebrateMilestone({
            finished: page >= numPages,
            page,
            numPages,
            segments: bounds.length,
            passedNow,
            bookTitle,
            toast,
            t,
          });
        }
      }
    },
    [numPages, segments, celebrate, bookTitle, onFinish, toast, t]
  );

  return { commit };
}

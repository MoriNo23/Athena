"use client";

import { Flame, FlameKindling } from "lucide-react";
import { useI18n, localeOf } from "@/lib/i18n";
import { dayKey, type StreakState } from "@/core/reading";

/**
 * Calendario del mes de la racha (estilo Duolingo): leído = llama llena,
 * salvado por un rescoldo = brasa, perdido = número apagado, hoy con anillo.
 * Solo se pinta el mes en curso; el estado llega ya calculado de core.
 */
export function StreakCalendar({ state, today }: { state: StreakState; today: Date }) {
  const { lang, t } = useI18n();
  const locale = localeOf(lang);
  const year = today.getFullYear();
  const month = today.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const blanks = (new Date(year, month, 1).getDay() + 6) % 7; // lunes primero
  const todayStart = new Date(year, month, today.getDate()).getTime();

  const monthName = new Date(year, month, 1)
    .toLocaleDateString(locale, { month: "long" })
    .replace(/^./, (c) => c.toUpperCase());

  // etiquetas de día de semana (lun…dom): semana conocida que empieza en lunes
  const weekdayFmt = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    weekdayFmt.format(new Date(2024, 0, 1 + i)).toUpperCase()
  );

  let readThisMonth = 0;
  const cells: React.ReactNode[] = [];
  for (let b = 0; b < blanks; b++) cells.push(<span key={`b${b}`} aria-hidden="true" />);
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month, d);
    const key = dayKey(date);
    const isToday = date.getTime() === todayStart;
    const isFuture = date.getTime() > todayStart;
    const frozen = state.frozenDays.has(key);
    const read = state.readDays.has(key);
    if (read && !isFuture) readThisMonth++;
    const base =
      "flex aspect-square items-center justify-center rounded-full text-sm tabular-nums";
    const ring = isToday ? "ring-2 ring-primary ring-inset" : "";
    cells.push(
      <span
        key={key}
        data-frozen={frozen || undefined}
        className={`${base} relative ${ring} ${
          frozen
            ? "border border-primary/60 bg-primary/20 text-primary"
            : read
              ? "bg-primary font-semibold text-primary-foreground"
              : isFuture
                ? "text-muted-foreground/70"
                : // círculo tenue como en los días leídos: hoy no parece 3× mayor
                  "bg-muted/60 text-muted-foreground"
        }`}
      >
        {/* el número siempre se lee; la llama es insignia, no sustituto */}
        <span className="tabular-nums">{d}</span>
        {frozen && (
          <FlameKindling className="absolute right-0 top-0 h-2.5 w-2.5" aria-hidden="true" />
        )}
        {read && !frozen && (
          <Flame className="absolute right-0 top-0 h-2.5 w-2.5" aria-hidden="true" />
        )}
      </span>
    );
  }

  return (
    <section data-testid="streak-calendar" className="brutal mx-auto mb-5 w-full max-w-xl bg-card p-4 sm:mb-8">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold">{monthName}</h2>
        <span className="flex items-center gap-1.5 text-sm font-medium text-primary">
          <FlameKindling className="h-4 w-4" aria-hidden="true" />
          {state.rescoldos === 1 ? t("lib.rescoldo1") : t("lib.rescoldos", { n: state.rescoldos })}
        </span>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{t("lib.rescoldoHint")}</p>
      <div className="mb-1 grid grid-cols-7 gap-1.5" aria-hidden="true">
        {weekdays.map((w, i) => (
          <span
            key={i}
            className="text-center text-[0.65rem] font-medium uppercase text-muted-foreground"
          >
            {w}
          </span>
        ))}
      </div>
      {/* El grid es decorativo (31 paradas de tab no informan): el resumen en
          texto cuenta el mes para lectores de pantalla; la leyenda sigue visible. */}
      <p className="sr-only">{t("streak.monthSummary", { n: readThisMonth })}</p>
      <div className="grid grid-cols-7 gap-1.5" aria-hidden="true">{cells}</div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Flame className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> {t("streak.read")}
        </span>
        <span className="flex items-center gap-1.5">
          <FlameKindling className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> {t("streak.frozen")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-muted-foreground/40" aria-hidden="true" />{" "}
          {t("streak.missed")}
        </span>
      </div>
    </section>
  );
}

"use client";

import { FlameKindling } from "lucide-react";
import { useI18n, localeOf } from "@/lib/i18n";
import { dayKey, type StreakState } from "@/core/reading";

/**
 * Monthly streak calendar as a strict date grid: read = solid terracotta,
 * saved by an ember = tinted cell, missed = quiet cell, today = outlined.
 * Only the current month is rendered; state arrives precomputed from core.
 */
export function StreakCalendar({ state, today }: { state: StreakState; today: Date }) {
  const { lang, t } = useI18n();
  const locale = localeOf(lang);
  const year = today.getFullYear();
  const month = today.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const blanks = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
  const todayStart = new Date(year, month, today.getDate()).getTime();

  const monthName = new Date(year, month, 1)
    .toLocaleDateString(locale, { month: "long" })
    .replace(/^./, (c) => c.toUpperCase());

  const weekdayFmt = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    weekdayFmt.format(new Date(2024, 0, 1 + i)).toUpperCase()
  );

  let readThisMonth = 0;
  const cells: React.ReactNode[] = [];
  for (let b = 0; b < blanks; b++) cells.push(<span key={`b${b}`} className="bg-background" aria-hidden="true" />);
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month, d);
    const key = dayKey(date);
    const isToday = date.getTime() === todayStart;
    const isFuture = date.getTime() > todayStart;
    const frozen = state.frozenDays.has(key);
    const read = state.readDays.has(key);
    if (read && !isFuture) readThisMonth++;
    const base =
      "flex h-10 items-center justify-center text-xs tabular-nums transition-colors sm:h-11";
    const ring = isToday ? "relative outline outline-1 -outline-offset-1 outline-primary" : "";
    cells.push(
      <span
        key={key}
        data-frozen={frozen || undefined}
        className={`${base} ${ring} ${
          frozen
            ? "bg-primary/20 text-primary"
            : read
              ? "bg-primary font-semibold text-primary-foreground"
              : isFuture
                ? "bg-background text-muted-foreground/50"
                : "bg-background text-muted-foreground"
        }`}
      >
        <span className="tabular-nums">{d}</span>
      </span>
    );
  }
  // Complete the final week so empty cells never expose the grid rule.
  for (let i = blanks + daysInMonth; i < 42; i++) {
    cells.push(<span key={`t${i}`} className="bg-background" aria-hidden="true" />);
  }

  return (
    <section data-testid="streak-calendar" className="w-full">
      <div className="editorial-section-head">
        <h2 className="editorial-section-title">{monthName}</h2>
        <span className="editorial-label flex items-center gap-1.5 text-primary">
          <FlameKindling className="h-3.5 w-3.5" aria-hidden="true" />
          {state.rescoldos === 1 ? t("lib.rescoldo1") : t("lib.rescoldos", { n: state.rescoldos })}
        </span>
      </div>
      <p className="mb-4 mt-3 max-w-xl font-serif-editorial text-base leading-snug text-muted-foreground">{t("lib.rescoldoHint")}</p>
      <div className="mb-2 grid grid-cols-7 gap-px bg-border" aria-hidden="true">
        {weekdays.map((w, i) => (
          <span
            key={i}
            className="bg-background py-1.5 text-center font-mono text-[10px] font-medium uppercase text-muted-foreground"
          >
            {w}
          </span>
        ))}
      </div>
      {/* The grid is decorative (31 tab stops would not inform): the textual
          month summary carries the value for screen readers. */}
      <p className="sr-only">{t("streak.monthSummary", { n: readThisMonth })}</p>
      <div className="grid grid-cols-7 gap-px border border-border bg-border" aria-hidden="true">{cells}</div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 bg-primary" aria-hidden="true" /> {t("streak.read")}
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 border border-primary/60 bg-primary/20" aria-hidden="true" /> {t("streak.frozen")}
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 border border-border bg-background" aria-hidden="true" /> {t("streak.missed")}
        </span>
      </div>
    </section>
  );
}

"use client";

import { useMemo } from "react";
import { BookOpen, FileWarning, Link2, Medal, MoreHorizontal, Pencil, RotateCcw, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { RailBar } from "@/components/rail/RailBar";
import { TodayRing } from "@/components/library/TodayRing";
import { dayKey, estimateFinishDate, groupSessionsByDay, isBookFinished, pickDailyRate, progressPct } from "@/core/reading";
import { useI18n, formatDate } from "@/lib/i18n";
import { useSettings } from "@/lib/settings";
import { BADGE_TIERS, RailTheme } from "@/core/types";
import type { BookWithSessions } from "@/hooks/use-library-books";

interface BookCardProps {
  book: BookWithSessions;
  segments: number;
  theme: RailTheme;
  onOpen: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onReset: () => void;
  /** disponible si el fichero desapareció de la carpeta: re-vincularlo */
  onRelink?: () => void;
  style?: React.CSSProperties;
}

/** Tarjeta de libro de la biblioteca: portada, mini-riel, ritmo y acciones */
export function BookCard({ book, segments, theme, onOpen, onDelete, onEdit, onReset, onRelink, style }: BookCardProps) {
  const { t, lang } = useI18n();
  const globalGoal = useSettings((s) => s.reading.dailyGoal);
  const pct = progressPct(book);
  // EPUB/PDF de carpeta recién escaneados: páginas desconocidas hasta el primer abrir
  const sinContar = book.totalPages <= 0;
  // «Terminado» es UNA definición (core): insignia o finishedAt. Llegar a la
  // última página sin registrar deja «badge pending», no terminado.
  const done = isBookFinished(book);
  const atEnd = !sinContar && book.currentPage >= book.totalPages;
  const sinAutor = !(book.author ?? "").trim();
  const sinFichero = Boolean(book.fileMissingAt);
  const synopsis = book.extras?.synopsis?.text?.trim();

  const rate = useMemo(() => pickDailyRate(groupSessionsByDay(book.sessions)), [book.sessions]);
  const eta = useMemo(() => (rate ? estimateFinishDate(book, rate.pages) : null), [book, rate]);
  const tierKey = BADGE_TIERS[book.badge?.tier ?? 1]?.key ?? "bronce";
  const tierLabel = t(`badge.${tierKey}`);

  // Resumen de hoy desde las sesiones que ya viajan en el payload (sin petición extra):
  // sin actividad hoy no se pinta progreso falso.
  const today = useMemo(
    () => groupSessionsByDay(book.sessions).get(dayKey(new Date())) ?? { pages: 0, minutes: 0 },
    [book.sessions]
  );
  const effectiveGoal = book.dailyGoal ?? globalGoal;
  const hasToday = today.pages > 0 || today.minutes > 0;
  // P3: el estado de HOY se nombra, no se adivina (sin empezar / en curso /
  // meta cumplida) — el anillo da el vistazo, la frase da el número.
  const metaHoy = Math.max(1, effectiveGoal);
  const hoyCumplida = today.pages >= metaHoy;
  const hoyEnCurso = today.pages > 0 && !hoyCumplida;

  return (
    <article
      className="brutal brutal-hover papel-ficha group flex gap-5 bg-card p-5 animate-fade-up"
      style={style}
    >
      <div
        className="relative h-40 w-28 shrink-0 overflow-hidden border-2 border-[var(--ink)] shadow-[3px_3px_0_0_var(--ink)] transition-transform group-hover:scale-[1.03]"
        aria-hidden="true"
      >
        {book.coverUrl ? (
          <img src={book.coverUrl} alt={t("card.coverAlt", { title: book.title })} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-secondary">
            <BookOpen className="h-8 w-8 text-muted-foreground" />
          </div>
        )}
        {done && (
          <div className="absolute inset-0 flex items-end justify-center bg-gradient-to-t from-black/70 to-transparent pb-2">
            <span className="bg-primary px-2 py-0.5 text-[11px] font-bold tracking-wide text-primary-foreground">
              {t("card.finishedTag")}
            </span>
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Título sin competencia: en punto grueso la fila de acciones cae
            debajo del título (siempre visibles, 44px); en el escritorio
            revela al volar y ENFOCA visible con teclado (crítica Sam). */}
        <div className="flex flex-col items-stretch gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
          <div className="min-w-0">
            <h3 className="line-clamp-2 font-display text-lg font-semibold leading-snug">
              {book.title}
            </h3>
            <p className="truncate text-sm text-muted-foreground">{book.author || t("card.unknownAuthor")}</p>
            {synopsis && (
              <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground" data-testid="card-synopsis">
                {synopsis}
              </p>
            )}
            {(book.badge || sinFichero || (!done && atEnd) || sinAutor) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {!done && atEnd && (
                  <span className="badge-chip" data-testid="card-badge-pending">
                    <Medal className="h-3 w-3" />
                    {t("card.badgePending")}
                  </span>
                )}
                {sinAutor && (
                  <span className="badge-chip" data-testid="card-badge-needs-author">
                    <Medal className="h-3 w-3" />
                    {t("card.badgeNeedsAuthor")}
                  </span>
                )}
                {book.badge && (
                  <span className={`badge-chip tier-${tierKey}`} data-testid="card-badge-chip">
                    <Medal className="h-3 w-3" />
                    {tierLabel} · {book.badge.readings} {book.badge.readings === 1 ? t("reading1") : t("readingsN")}
                  </span>
                )}
                {sinFichero && (
                  <span
                    className="badge-chip text-destructive"
                    data-testid="card-sinfile"
                    title={t("card.fileMissingTip")}
                  >
                    <FileWarning className="h-3 w-3" />
                    {t("card.fileMissing")}
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center justify-end sm:order-last">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 text-muted-foreground transition-opacity hover:text-foreground sm:h-10 sm:w-10"
                  aria-label={t("card.actions", { title: book.title })}
                  data-testid="card-actions"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {sinFichero && onRelink && (
                  <DropdownMenuItem onClick={onRelink} className="min-h-11 gap-2 text-destructive" data-testid="card-relink">
                    <Link2 className="h-4 w-4" /> {t("card.relink", { title: book.title })}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={onEdit} className="min-h-11 gap-2" data-testid="card-edit">
                  <Pencil className="h-4 w-4" /> {t("card.edit", { title: book.title })}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onReset} className="min-h-11 gap-2" data-testid="card-reset">
                  <RotateCcw className="h-4 w-4" /> {t("card.reset", { title: book.title })}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={onDelete}
                  className="min-h-11 gap-2 text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive"
                >
                  <Trash2 className="h-4 w-4" /> {t("card.delete", { title: book.title })}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="mt-3">
          <RailBar
            totalPages={book.totalPages}
            currentPage={book.currentPage}
            settings={{ position: "bottom", segments: Math.min(segments, 14), theme, showLabels: false, celebrate: false }}
            compact
          />
        </div>

        {/* Móvil: apiladas — páginas y ETA en una sola columna angosta; el
            justify-between de una fila de 348px cortaba la ETA en huérfana. */}
        <div className="mt-2 flex flex-col gap-0.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span className="tabular-nums">
            {sinContar ? t("card.pagesUnknown") : t("card.pages", { cur: book.currentPage, total: book.totalPages })}{" "}
            {!sinContar && <>· <span className="font-medium text-foreground">{pct}%</span></>}
          </span>
          {eta && !done && !atEnd && (
            <span className="italic">{t("card.eta", { date: formatDate(eta, lang) })}</span>
          )}
        </div>

        {((!done && !atEnd) || hasToday) && (
          <p
            className="mt-1 flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground"
            data-testid="card-today-summary"
          >
            <TodayRing pages={today.pages} goal={metaHoy} />
            <span className={hoyCumplida ? "font-medium text-emerald-600 dark:text-emerald-400" : undefined}>
              {hoyCumplida
                ? t("card.todayGoalMet", { p: today.pages, g: metaHoy })
                : hoyEnCurso
                  ? t("card.todayProgress", { p: today.pages, g: metaHoy, m: today.minutes })
                  : t("card.todayNone", { g: metaHoy })}
            </span>
          </p>
        )}

        <div className="mt-auto pt-3">
          <Button
            onClick={onOpen}
            className="h-11 w-full gap-2"
            variant={done || atEnd ? "secondary" : "default"}
            aria-label={`${done || atEnd ? t("card.reread") : book.currentPage > 1 ? t("card.continue") : t("card.start")} — ${book.title}`}
          >
            <BookOpen className="h-4 w-4" />
            {done || atEnd ? t("card.reread") : book.currentPage > 1 ? t("card.continue") : t("card.start")}
          </Button>
        </div>
      </div>
    </article>
  );
}

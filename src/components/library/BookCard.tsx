"use client";

import { useMemo } from "react";
import { BookOpen, FileWarning, Link2, Medal, MoreHorizontal, Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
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
import { portadaUrlDe } from "@/core/cover";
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
  /** open the edit sheet with the author lookup one click away */
  onFindAuthor?: () => void;
  /** available when the file disappeared from its folder: relink it */
  onRelink?: () => void;
}

/** Library ledger row: cover, typographic record, progress rail and actions. */
export function BookCard({ book, segments, theme, onOpen, onDelete, onEdit, onReset, onRelink, onFindAuthor }: BookCardProps) {
  const { t, lang } = useI18n();
  const globalGoal = useSettings((s) => s.reading.dailyGoal);
  const pct = progressPct(book);
  // Freshly scanned folder EPUB/PDF books have unknown pages until first open.
  const sinContar = book.totalPages <= 0;
  // "Finished" has ONE definition (core): badge or finishedAt.
  const done = isBookFinished(book);
  const atEnd = !sinContar && book.currentPage >= book.totalPages;
  const sinAutor = !(book.author ?? "").trim();
  const sinFichero = Boolean(book.fileMissingAt);
  const rate = useMemo(() => pickDailyRate(groupSessionsByDay(book.sessions)), [book.sessions]);
  const eta = useMemo(() => (rate ? estimateFinishDate(book, rate.pages) : null), [book, rate]);
  const tierKey = BADGE_TIERS[book.badge?.tier ?? 1]?.key ?? "bronce";
  const tierLabel = t(`badge.${tierKey}`);
  const coverSrc = book.coverUrl ?? portadaUrlDe(book);

  // Today's summary comes from sessions already in the payload (no extra fetch).
  const today = useMemo(
    () => groupSessionsByDay(book.sessions).get(dayKey(new Date())) ?? { pages: 0, minutes: 0 },
    [book.sessions]
  );
  const effectiveGoal = book.dailyGoal ?? globalGoal;
  const hasToday = today.pages > 0 || today.minutes > 0;
  const metaHoy = Math.max(1, effectiveGoal);
  const hoyCumplida = today.pages >= metaHoy;
  const hoyEnCurso = today.pages > 0 && !hoyCumplida;

  return (
    <article className="book-row group" data-testid="book-row">
      <div className="grid grid-cols-[72px_minmax(0,1fr)] items-start gap-4 py-5 sm:grid-cols-[92px_minmax(0,1fr)] sm:gap-6 sm:py-6">
        <div
          className="book-cover relative row-span-2 h-[108px] w-[72px] shrink-0 overflow-hidden bg-secondary sm:h-[138px] sm:w-[92px]"
          aria-hidden="true"
        >
          {coverSrc ? (
            <img src={coverSrc} alt={t("card.coverAlt", { title: book.title })} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-secondary">
              <BookOpen className="h-7 w-7 text-muted-foreground" />
            </div>
          )}
          {done && (
            <div className="absolute inset-x-0 bottom-0 bg-foreground px-1.5 py-1 text-center">
              <span className="text-[9px] font-semibold uppercase tracking-[0.1em] text-background">
                {t("card.finishedTag")}
              </span>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="line-clamp-2 font-serif-editorial text-[1.35rem] font-medium leading-[1.02] tracking-[-0.02em] sm:text-[1.65rem]">
                {book.title}
              </h3>
              <p className="editorial-label mt-2 truncate text-muted-foreground">
                {book.author || t("card.unknownAuthor")}
              </p>
              {(book.badge || sinFichero || (!done && atEnd) || sinAutor) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {!done && atEnd && (
                    <span className="badge-chip" data-testid="card-badge-pending">
                      <Medal className="h-3 w-3" />
                      {t("card.badgePending")}
                    </span>
                  )}
                  {sinAutor && (
                    onFindAuthor ? (
                      <button
                        type="button"
                        className="badge-chip"
                        data-testid="card-badge-needs-author"
                        title={t("edit.searchAuthor")}
                        onClick={onFindAuthor}
                      >
                        <Search className="h-3 w-3" />
                        {t("card.findAuthorCta")}
                      </button>
                    ) : (
                      <span className="badge-chip" data-testid="card-badge-needs-author">
                        <Medal className="h-3 w-3" />
                        {t("card.badgeNeedsAuthor")}
                      </span>
                    )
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
            <div className="flex shrink-0 items-center justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 text-muted-foreground transition-colors hover:text-foreground sm:h-10 sm:w-10"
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

          <div className="mt-4">
            <RailBar
              totalPages={book.totalPages}
              currentPage={book.currentPage}
              settings={{ position: "bottom", segments: Math.min(segments, 14), theme, showLabels: false, celebrate: false }}
              compact
            />
          </div>

          {/* Stacked at every width: the ETA basis line is too long to share
              a row with the page count (it wrapped into it at card widths). */}
          <div className="mt-2 flex flex-col gap-0.5 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {sinContar ? t("card.pagesUnknown") : t("card.pages", { cur: book.currentPage, total: book.totalPages })}{" "}
              {!sinContar && <>· <span className="font-semibold text-foreground">{pct}%</span></>}
            </span>
            {eta && !done && !atEnd && rate && (
              <span className="italic">
                {t("card.eta", { date: formatDate(eta, lang) })} · ~{Math.round(rate.pages)} {t("card.pgDay")} (
                {t(rate.source === "7d" ? "card.eta7" : rate.source === "30d" ? "card.eta30" : "card.etaTotal")})
              </span>
            )}
          </div>

          {((!done && !atEnd) || hasToday) && (
            <p
              className="mt-2 flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground"
              data-testid="card-today-summary"
            >
              <TodayRing pages={today.pages} goal={metaHoy} />
              <span className={hoyCumplida ? "font-semibold text-emerald-700 dark:text-emerald-400" : undefined}>
                {hoyCumplida
                  ? t("card.todayGoalMet", { p: today.pages, g: metaHoy })
                  : hoyEnCurso
                    ? t("card.todayProgress", { p: today.pages, g: metaHoy, m: today.minutes })
                    : t("card.todayNone", { g: metaHoy })}
              </span>
            </p>
          )}

          <div className="mt-auto flex items-end justify-end pt-4">
            <Button
              onClick={onOpen}
              className="h-11 w-full gap-2 px-6 sm:w-auto"
              variant={done || atEnd ? "secondary" : "default"}
              aria-label={`${done || atEnd ? t("card.reread") : book.currentPage > 1 ? t("card.continue") : t("card.start")} — ${book.title}`}
            >
              <BookOpen className="h-4 w-4" />
              {done || atEnd ? t("card.reread") : book.currentPage > 1 ? t("card.continue") : t("card.start")}
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

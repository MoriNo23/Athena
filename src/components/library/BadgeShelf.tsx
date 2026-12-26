"use client";

import { useMemo } from "react";
import { Medal, Trophy } from "lucide-react";
import { BADGE_TIERS } from "@/core/types";
import { portadaUrlDe } from "@/core/cover";
import { useI18n } from "@/lib/i18n";
import type { BookWithSessions } from "@/hooks/use-library-books";

interface BadgeShelfProps {
  books: BookWithSessions[];
  onOpen: (book: BookWithSessions) => void;
}

/**
 * Collection shelf: one medal per finished book. The real cover is the face of
 * the badge; the frame shows its tier (Bronze -> Silver -> Gold -> Diamond)
 * according to rereads.
 */
export function BadgeShelf({ books, onOpen }: BadgeShelfProps) {
  const { t } = useI18n();
  const badges = useMemo(
    () =>
      books
        .filter((b) => b.badge)
        .sort((a, b) => b.badge!.tier - a.badge!.tier || b.badge!.readings - a.badge!.readings),
    [books]
  );

  const summary = useMemo(() => {
    if (badges.length === 0) return null;
    const top = badges[0].badge!.tier;
    return `${badges.length} ${badges.length === 1 ? t("shelf.badge1") : t("shelf.badgesN")}${
      top >= 3 ? t("shelf.goldOrBetter", { n: badges.filter((b) => b.badge!.tier >= 3).length }) : ""
    }`;
  }, [badges, t]);

  return (
    <section className="w-full" data-testid="badge-shelf">
      <div className="editorial-section-head">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="editorial-section-title">{t("shelf.title")}</h2>
        </div>
        <span className="editorial-meta text-right text-muted-foreground">
          {summary ?? t("shelf.emptySummary")}
        </span>
      </div>

      {badges.length === 0 ? (
        <p className="border-b border-border py-8 font-serif-editorial text-base leading-snug text-muted-foreground">
          {t("shelf.emptyBody")}
        </p>
      ) : (
        <div className="flex flex-wrap gap-x-5 gap-y-7 border-b border-border pt-6">
          {badges.map((b) => {
            const tier = b.badge!.tier;
            const meta = BADGE_TIERS[tier] ?? BADGE_TIERS[1];
            const tierLabel = t(`badge.${meta.key}`);
            const nextTier =
              tier === 1 ? t("shelf.nextBronce") : tier === 2 ? t("shelf.nextPlata") : tier === 3 ? t("shelf.nextOro") : t("shelf.maxTier");
            const coverSrc = b.coverUrl ?? portadaUrlDe(b);
            return (
              <button
                key={b.badge ? b.id : b.id}
                onClick={() => onOpen(b)}
                className="group flex w-24 flex-col items-start gap-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                aria-label={t("shelf.open", { title: b.title, tier: tierLabel })}
                data-testid="badge-item"
              >
                <div className={`badge-frame tier-${meta.key} h-20 w-20 transition-transform group-hover:-translate-y-0.5`}>
                  {coverSrc ? (
                    <img
                      src={coverSrc}
                      alt={t("shelf.badgeAlt", { title: b.title })}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-secondary">
                      <Medal className="h-7 w-7 text-muted-foreground" />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold" title={b.title}>
                    {b.title}
                  </p>
                  <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    {tierLabel} · {b.badge!.readings} {b.badge!.readings === 1 ? t("reading1") : t("readingsN")}
                  </p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground/80">{nextTier}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

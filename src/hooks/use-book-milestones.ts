"use client";

import { useCallback, useEffect, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import { useI18n } from "@/lib/i18n";
import type { BookDTO } from "@/core/types";

/** Parches de ficha que el lector puede tocar en vivo */
export type BookPatch = { milestones?: number | null; dailyGoal?: number | null };

/**
 * Ajustes individuales del libro (hitos y meta diaria): actualización
 * optimista + confirmación desde la BD. null = heredar el global.
 */
export function useBookMilestones(opts: {
  book: BookDTO;
  onBookChange?: (book: BookDTO) => void;
}) {
  const { book, onBookChange } = opts;
  const { toast } = useToast();
  const { t } = useI18n();
  const bookRef = useRef(book);
  const confirmedRef = useRef(book);
  const seqRef = useRef(0);
  const chainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    bookRef.current = book;
  }, [book]);

  const patchBook = useCallback(
    (patch: BookPatch) => {
      const onlyMilestones = "milestones" in patch;
      const onlyDailyGoal = "dailyGoal" in patch;
      if (!onlyMilestones && !onlyDailyGoal) return;
      const before = bookRef.current;
      const optimistic: BookDTO = {
        ...before,
        ...(onlyMilestones ? { milestones: patch.milestones ?? null } : {}),
        ...(onlyDailyGoal ? { dailyGoal: patch.dailyGoal ?? null } : {}),
      };
      bookRef.current = optimistic;
      // optimista: los dos campos viajan en el mismo PATCH, se aplican juntos
      onBookChange?.(optimistic);
      const id = ++seqRef.current;
      chainRef.current = chainRef.current.then(async () => {
        try {
          const res = await fetch(`/api/books/${book.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = (await res.json()) as { book?: BookDTO };
          if (data.book) {
            confirmedRef.current = data.book;
            if (id === seqRef.current) {
              bookRef.current = data.book;
              onBookChange?.(data.book);
            }
          } else if (id === seqRef.current) {
            confirmedRef.current = optimistic;
          }
          if (id === seqRef.current && onlyMilestones) {
            toast({
              title: t("milestones.updatedTitle"),
              description: t("milestones.updatedBody", {
                title: book.title,
                n: patch.milestones ?? 0,
              }),
              duration: 3500,
            });
          }
        } catch {
          if (id !== seqRef.current) return;
          const reverted = confirmedRef.current;
          bookRef.current = reverted;
          onBookChange?.(reverted);
          toast({
            title: t("extras.saveErrorTitle"),
            description: t("extras.saveErrorBody"),
            variant: "destructive",
          });
        }
      });
    },
    [book.id, book.title, onBookChange, toast, t]
  );

  return { patchBook };
}

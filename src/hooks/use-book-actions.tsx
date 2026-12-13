"use client";

import { useCallback, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { useI18n } from "@/lib/i18n";
import type { BookWithSessions } from "@/hooks/use-library-books";

/**
 * Acciones destructivas de la biblioteca (con confirmación): eliminar un libro,
 * reiniciar sus lecturas y reiniciar todo el progreso. Los guardas anti doble
 * clic (resettingOne/resettingAll) evitan disparos repetidos.
 */
export function useBookActions(opts: { onBooksChanged: () => Promise<void> }) {
  const { onBooksChanged } = opts;
  const { toast } = useToast();
  const { t } = useI18n();
  const [deleteTarget, setDeleteTarget] = useState<BookWithSessions | null>(null);
  const [editTarget, setEditTarget] = useState<BookWithSessions | null>(null);
  const [resetTarget, setResetTarget] = useState<BookWithSessions | null>(null);
  const [resetAllOpen, setResetAllOpen] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);
  const [resettingOne, setResettingOne] = useState(false);

  /** Deshacer borrado, reset o reset-all: la papelera del servidor decide según la instantánea */
  const undoAction = useCallback(
    async (id: string, kind: "delete" | "reset" | "resetAll") => {
      try {
        const res = await fetch("/api/books/undo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        });
        if (!res.ok) {
          toast({
            title: t("lib.undoExpiredTitle"),
            description: t("lib.undoExpiredBody"),
            variant: "destructive",
          });
          return;
        }
        const data = await res.json();
        toast(
          kind === "resetAll"
            ? { title: t("lib.resetAllRestoredTitle"), description: t("lib.resetAllRestoredBody", { n: data.books ?? 0 }) }
            : kind === "reset"
              ? { title: t("lib.resetRestoredTitle"), description: t("lib.resetRestoredBody", { title: data.book?.title ?? "" }) }
              : { title: t("lib.restoredTitle"), description: t("lib.restoredBody", { title: data.book?.title ?? "" }) }
        );
        await onBooksChanged();
      } catch {
        toast({ title: t("lib.actionErrorTitle"), description: t("lib.undoErrorBody"), variant: "destructive" });
      }
    },
    [onBooksChanged, toast, t]
  );

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    const title = deleteTarget.title;
    const bookId = deleteTarget.id;
    try {
      const res = await fetch(`/api/books/${bookId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast({
        title: t("lib.deletedTitle"),
        description: title,
        duration: 10000,
        action: (
          <ToastAction altText={t("lib.undoAction")} onClick={() => void undoAction(bookId, "delete")}>
            {t("lib.undoAction")}
          </ToastAction>
        ),
      });
      setDeleteTarget(null);
      await onBooksChanged();
    } catch {
      toast({ title: t("lib.actionErrorTitle"), description: t("lib.deleteErrorBody"), variant: "destructive" });
    }
  }, [deleteTarget, onBooksChanged, toast, undoAction, t]);

  const confirmReset = useCallback(async () => {
    if (!resetTarget || resettingOne) return;
    setResettingOne(true);
    try {
      const res = await fetch(`/api/books/${resetTarget.id}/reset`, { method: "POST" });
      if (!res.ok) throw new Error();
      const bookId = resetTarget.id;
      toast({
        title: t("lib.resetDoneTitle"),
        description: t("lib.resetDoneBody", { title: resetTarget.title }),
        duration: 10000,
        action: (
          <ToastAction altText={t("lib.undoAction")} onClick={() => void undoAction(bookId, "reset")}>
            {t("lib.undoAction")}
          </ToastAction>
        ),
      });
      setResetTarget(null);
      await onBooksChanged();
    } catch {
      toast({ title: t("lib.actionErrorTitle"), description: t("lib.resetErrorBody"), variant: "destructive" });
    } finally {
      setResettingOne(false);
    }
  }, [resetTarget, resettingOne, onBooksChanged, toast, undoAction, t]);

  const confirmResetAll = useCallback(async () => {
    setResettingAll(true);
    try {
      const res = await fetch("/api/progress/reset-all", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error();
      toast({
        title: t("lib.resetAllDoneTitle"),
        description: t("lib.resetAllDoneBody", { n: data.books }),
        duration: 10000,
        action: (
          // id fijo de la instantánea resetAll (espejado en server/api.ts y public/athena-offline.js)
          <ToastAction altText={t("lib.undoAction")} onClick={() => void undoAction("resetall01", "resetAll")}>
            {t("lib.undoAction")}
          </ToastAction>
        ),
      });
      setResetAllOpen(false);
      await onBooksChanged();
    } catch {
      toast({ title: t("lib.actionErrorTitle"), description: t("lib.resetAllErrorBody"), variant: "destructive" });
    } finally {
      setResettingAll(false);
    }
  }, [onBooksChanged, toast, undoAction, t]);

  return {
    deleteTarget,
    setDeleteTarget,
    editTarget,
    setEditTarget,
    resetTarget,
    setResetTarget,
    resetAllOpen,
    setResetAllOpen,
    resettingAll,
    resettingOne,
    confirmDelete,
    confirmReset,
    confirmResetAll,
  };
}

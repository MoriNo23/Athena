"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSettings } from "@/lib/settings";
import { useToast } from "@/hooks/use-toast";
import { useI18n } from "@/lib/i18n";
import type { BookDTO, BookExtras } from "@/core/types";

/**
 * Extras del libro (notas, pausas, hitos por panel) con patch optimista y
 * persistencia, y estado abierto/colapsado del panel de ajustes persistido
 * en localStorage.
 */
export function useBookExtras(opts: {
  book: BookDTO;
  onBookChange?: (book: BookDTO) => void;
}) {
  const { book, onBookChange } = opts;
  const modes = useSettings((s) => s.modes);
  const { toast } = useToast();
  const { t } = useI18n();

  const [extras, setExtras] = useState<BookExtras>(() => book.extras ?? {});
  const extrasRef = useRef<BookExtras>(extras);
  const bookRef = useRef(book);

  // Recuerda si el usuario dejó el panel colapsado: se restaura tal cual en cualquier libro.
  // Sin regla guardada = cerrado: la primera lectura es texto puro hasta que pides el dock.
  const [dockOpen, setDockOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem("riel-dock-open") === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    bookRef.current = book;
  }, [book]);

  const patchExtras = useCallback(
    (patch: Partial<BookExtras>) => {
      const prev = extrasRef.current;
      const merged = { ...prev, ...patch };
      extrasRef.current = merged;
      setExtras(merged);
      onBookChange?.({ ...bookRef.current, extras: merged });
      void (async () => {
        try {
          const res = await fetch(`/api/books/${book.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ extras: merged }),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
        } catch {
          // Sin guardado NO fingimos que guardó: aviso + rollback optimista
          // (solo si nadie parcheó después; si no, pisaríamos un parche más nuevo).
          toast({
            title: t("extras.saveErrorTitle"),
            description: t("extras.saveErrorBody"),
            variant: "destructive",
          });
          if (extrasRef.current === merged) {
            extrasRef.current = prev;
            setExtras(prev);
            onBookChange?.({ ...bookRef.current, extras: prev });
          }
        }
      })();
    },
    [book.id, onBookChange, toast, t]
  );

  // Persistir el estado abierto/colapsado del panel de ajustes
  useEffect(() => {
    try {
      localStorage.setItem("riel-dock-open", dockOpen ? "1" : "0");
    } catch {
      /* noop */
    }
  }, [dockOpen]);

  return { extras, extrasRef, bookRef, patchExtras, dockOpen, setDockOpen, modes };
}

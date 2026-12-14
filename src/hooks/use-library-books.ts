"use client";

import { useCallback, useMemo, useState } from "react";
import { computeStreakState, dayKey, groupSessionsByDay, isBookFinished } from "@/core/reading";
import type { BookDTO } from "@/core/types";

export type BookWithSessions = BookDTO & {
  sessions: { pagesRead: number; minutes: number; date: string }[];
};

/** Biblioteca: carga de libros, fusión de parches y stats globales de hoy */
export function useLibraryBooks() {
  const [books, setBooks] = useState<BookWithSessions[] | null>(null);
  const [failed, setFailed] = useState(false);

  const fetchBooks = useCallback(async () => {
    try {
      const res = await fetch("/api/books", { cache: "no-store" });
      // candado: la puerta real es /login (el proxy redirige páginas). En
      // cliente, una sesión vencida a mitad de camino vuelve a la puerta.
      if (res.status === 401) {
        const destino = encodeURIComponent(window.location.pathname);
        window.location.assign(`/login?next=${destino}`);
        return;
      }
      const data = await res.json();
      setFailed(false);
      setBooks(data.books ?? []);
    } catch {
      // Error ≠ vacío: la vista muestra el panel con Reintentar, nunca el
      // estado «biblioteca vacía» (eso parece pérdida de datos). Si ya había
      // libros cargados, se quedan en pantalla (un re-fetch fallido no vacía
      // la estantería): la vista muestra un aviso inline con Reintentar.
      setFailed(true);
      setBooks((prev) => prev ?? []);
    }
  }, []);

  /** fusiona cambios parciales de un libro (ficha/portada/insignia) en el estado local */
  const updateBook = useCallback((patch: Partial<BookWithSessions> & { id: string }) => {
    setBooks((prev) => (prev ? prev.map((b) => (b.id === patch.id ? { ...b, ...patch } : b)) : prev));
  }, []);

  const stats = useMemo(() => {
    const allSessions = (books ?? []).flatMap((b) => b.sessions);
    const dayMap = groupSessionsByDay(allSessions);
    const todayKey = dayKey(new Date());
    const today = dayMap.get(todayKey) ?? { pages: 0, minutes: 0 };
    const streakState = computeStreakState(dayMap);
    // Una sola fuente de verdad con la tarjeta y la estantería (isBookFinished):
    // insignia ganada o finishedAt (las páginas solas dejan «badge pending»).
    const finished = (books ?? []).filter(isBookFinished).length;
    return {
      streak: streakState.streak,
      streakState,
      readToday: dayMap.has(todayKey),
      pagesToday: today.pages,
      minutesToday: today.minutes,
      finished,
    };
  }, [books]);

  return { books, fetchBooks, updateBook, stats, failed };
}

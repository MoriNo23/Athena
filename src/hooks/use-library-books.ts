"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeStreakState, dayKey, groupSessionsByDay, isBookFinished } from "@/core/reading";
import { portadaUrlDe } from "@/core/cover";
import type { BookDTO } from "@/core/types";

export type BookWithSessions = BookDTO & {
  sessions: { pagesRead: number; minutes: number; date: string }[];
};

/** Biblioteca: carga de libros, fusión de parches y stats globales de hoy */
export function useLibraryBooks() {
  const [books, setBooks] = useState<BookWithSessions[] | null>(null);
  const [failed, setFailed] = useState(false);
  const requestSeq = useRef(0);
  const [dayStamp, setDayStamp] = useState(() => dayKey(new Date()));

  // "Hoy" no puede quedarse congelado si la app sigue abierta al cruzar medianoche.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refreshDay = () => setDayStamp(dayKey(new Date()));
    const scheduleMidnight = () => {
      const now = new Date();
      const next = new Date(now);
      next.setHours(24, 0, 0, 0);
      timer = setTimeout(() => {
        refreshDay();
        scheduleMidnight();
      }, Math.max(1000, next.getTime() - now.getTime() + 1000));
    };
    scheduleMidnight();
    document.addEventListener("visibilitychange", refreshDay);
    window.addEventListener("focus", refreshDay);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshDay);
      window.removeEventListener("focus", refreshDay);
    };
  }, []);

  const fetchBooks = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const res = await fetch("/api/books", { cache: "no-store" });
      // candado: la puerta real es /login (el proxy redirige páginas). En
      // cliente, una sesión vencida a mitad de camino vuelve a la puerta.
      if (res.status === 401) {
        const destino = encodeURIComponent(window.location.pathname);
        window.location.assign(`/login?next=${destino}`);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { books?: unknown };
      if (!Array.isArray(data.books)) throw new Error("invalid books response");
      if (seq !== requestSeq.current) return;
      setFailed(false);
      setBooks(data.books as BookWithSessions[]);
    } catch {
      // Error ≠ vacío: la vista muestra el panel con Reintentar, nunca el
      // estado «biblioteca vacía» (eso parece pérdida de datos). Si ya había
      // libros cargados, se quedan en pantalla (un re-fetch fallido no vacía
      // la estantería): la vista muestra un aviso inline con Reintentar.
      if (seq !== requestSeq.current) return;
      setFailed(true);
      setBooks((prev) => prev ?? []);
    }
  }, []);

  /** fusiona cambios parciales de un libro (ficha/portada/insignia) en el estado local */
  const updateBook = useCallback((patch: Partial<BookWithSessions> & { id: string }) => {
    setBooks((prev) =>
      prev
        ? prev.map((b) => {
            if (b.id !== patch.id) return b;
            const actualizado = { ...b, ...patch };
            // la portada se sirve por la misma ruta: cache-bust para que la
            // tarjeta/estantería no siga enseñando la imagen vieja
            if (Object.prototype.hasOwnProperty.call(patch, "coverPath")) {
              actualizado.coverUrl = portadaUrlDe(actualizado, Date.now());
            }
            return actualizado;
          })
        : prev
    );
  }, []);

  const stats = useMemo(() => {
    const allSessions = (books ?? []).flatMap((b) => b.sessions);
    const dayMap = groupSessionsByDay(allSessions);
    const today = dayMap.get(dayStamp) ?? { pages: 0, minutes: 0 };
    const streakState = computeStreakState(dayMap);
    // Una sola fuente de verdad con la tarjeta y la estantería (isBookFinished):
    // insignia ganada o finishedAt (las páginas solas dejan «badge pending»).
    const finished = (books ?? []).filter(isBookFinished).length;
    return {
      streak: streakState.streak,
      streakState,
      readToday: dayMap.has(dayStamp),
      pagesToday: today.pages,
      minutesToday: today.minutes,
      finished,
    };
  }, [books, dayStamp]);

  return { books, fetchBooks, updateBook, stats, failed };
}

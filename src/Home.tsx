"use client";

import { useCallback, useEffect, useState } from "react";
import { LibraryView } from "@/components/library/LibraryView";
import { ReaderView } from "@/components/reader/ReaderView";
import { hidratarAjustes } from "@/lib/settings";
import type { BookDTO } from "@/core/types";
import type { BookWithSessions } from "@/hooks/use-library-books";

export function Home() {
  const [activeBook, setActiveBook] = useState<BookWithSessions | null>(null);

  // Fuente única de ajustes: arranca la hidratación desde db/config.json
  // (el localStorage solo cruzó la migración de la instalación vieja).
  useEffect(() => {
    void hidratarAjustes();
  }, []);

  /**
   * El lector abre el libro CON sesiones (payload de la biblioteca). Los
   * parches de vuelta (hitos, meta, insignia) llegan sin la relación `sessions`
   * (respuestas de PATCH sin include): se preserva la que trajo el libro.
   */
  const mergeBook = useCallback((b: BookDTO) => {
    setActiveBook((prev) => {
      // Un PATCH que responde después de cerrar el lector no puede reabrirlo.
      if (!prev || prev.id !== b.id) return prev;
      return {
        ...prev,
        ...b,
        sessions: ("sessions" in b ? b.sessions : undefined) ?? prev.sessions ?? [],
      } as BookWithSessions;
    });
  }, []);
  const closeBook = useCallback(() => setActiveBook(null), []);

  return (
    <main className="min-h-screen">
      {activeBook ? (
        <ReaderView
          book={activeBook}
          onBack={closeBook}
          onBookChange={mergeBook}
        />
      ) : (
        <LibraryView onOpen={(b) => setActiveBook(b)} />
      )}
    </main>
  );
}

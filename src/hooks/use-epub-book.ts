"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { parseEpub, type EpubBook } from "@/core/epub";
import type { TeleprompterBlock } from "@/core/teleprompter";

/**
 * Carga y parsea un EPUB del servidor para el lector.
 * Devuelve las páginas virtuales, el índice de capítulos y un proveedor
 * getPageBlocks(p) que alimenta el modo teleprompter con los bloques reales
 * (h1-h4 incluidos, para que el flujo reconozca los títulos).
 */
export function useEpubBook(filePath: string | null) {
  const [book, setBook] = useState<EpubBook | null>(null);
  const [loading, setLoading] = useState(filePath != null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const bookRef = useRef<EpubBook | null>(null);
  /** Carga en curso: getPageBlocks la espera para no devolver una página vacía
      si el teleprompter se abre antes de que acabe el parseo. */
  const loadRef = useRef<Promise<void> | null>(null);
  const retry = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    bookRef.current = book;
  }, [book]);

  useEffect(() => {
    if (!filePath) {
      bookRef.current = null;
      loadRef.current = null;
      setBook(null);
      setLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setBook(null);

    const load = (async () => {
      try {
        const res = await fetch(filePath);
        if (!res.ok) throw new Error("No se pudo descargar el EPUB. Puede haberse movido o borrado.");
        const data = await res.arrayBuffer();
        const parsed = await parseEpub(data);
        if (cancelled) return;
        bookRef.current = parsed;
        setBook(parsed);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "No se pudo abrir el EPUB.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    loadRef.current = load;

    return () => {
      cancelled = true;
    };
  }, [filePath, reloadKey]);

  /** Bloques de texto de la página p (1-based) para el teleprompter continuo.
      P2: las figuras del EPUB viajan como tarjetas de imagen (el extractor
      ya las resolvió a dataURL dentro del presupuesto; las descartadas no
      llegan aquí). El toggle pausaImagen las filtra después la ventana. */
  const getPageBlocks = useCallback(async (p: number): Promise<TeleprompterBlock[]> => {
    if (loadRef.current) await loadRef.current;
    const pages = bookRef.current?.pages;
    if (!pages) return [];
    const page = pages[Math.min(Math.max(1, p), pages.length) - 1];
    const blocks: TeleprompterBlock[] = [];
    for (const b of page.blocks) {
      if (b.kind === "img") {
        if (b.src) blocks.push({ kind: "p", text: "", image: b.src });
        continue;
      }
      if (!b.text.trim()) continue;
      blocks.push({ kind: b.kind, text: b.text });
    }
    return blocks;
  }, []);

  return { book, pages: book?.pages ?? null, chapters: book?.chapters ?? [], loading, error, getPageBlocks, retry };
}

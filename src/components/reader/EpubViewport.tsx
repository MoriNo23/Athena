"use client";

import { memo, useCallback, useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { reflowFilterCss, useSettings } from "@/lib/settings";
import { useI18n } from "@/lib/i18n";
import { paginaVisibleEnScroll, type EpubPage } from "@/core/epub";
import { TextBlocks } from "@/components/reader/TextBlocks";
import { useTheme } from "next-themes";
import { animarGiroPagina } from "@/lib/utils";

interface EpubViewportProps {
  /** páginas virtuales ya parseadas (null = cargando) */
  pages: EpubPage[] | null;
  pageNum: number;
  /** multiplicador global de tamaño de letra del lector (A−/A+) */
  fontScale: number;
  /** Ctrl+rueda y teclas +/− ajustan la letra en vez del zoom */
  onFontDelta: (dir: 1 | -1) => void;
  /** vista continua: todas las páginas en un desplazamiento (opt-in) */
  continuous?: boolean;
  /** la página bajo el punto medio del visor cambió por scroll (solo continuo) */
  onVisiblePage?: (page: number) => void;
}

/**
 * Visor de EPUB: la página virtual como texto serif sobre el fondo del tema,
 * con los mismos filtros anti-fatiga (papel/sepia/noche + tinte cálido) que
 * el visor de PDF. Reutiliza data-viewport="pdf" para que los atajos, el
 * salto de ↑/↓ y el cierre del diccionario al hacer scroll funcionen igual.
 */
export const EpubViewport = memo(function EpubViewport({ pages, pageNum, fontScale, onFontDelta, continuous = false, onVisiblePage }: EpubViewportProps) {
  const filters = useSettings((s) => s.filters);
  const wheelBoost = useSettings((s) => s.reading.wheelBoost);
  const { t } = useI18n();
  const cssFilter = reflowFilterCss(filters);
  const warmth = filters.warmth;
  const { resolvedTheme } = useTheme();
  const oscuro = resolvedTheme !== "light";
  const containerRef = useRef<HTMLDivElement>(null);

  // ---- Foco inicial del visor (mismo contrato que PdfViewport) ----
  useEffect(() => {
    if (!pages) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    containerRef.current?.focus({ preventScroll: true });
  }, [pages]);

  // ---- Cambio de página: volver al inicio del texto ----
  // Reset INSTANTÁNEO: el giro ya tiene su movimiento (el desliz de entrada);
  // una subida suave compitiendo con ese desliz era dos movimientos a la vez.
  const prevPageRef = useRef<number | null>(null);
  useEffect(() => {
    if (continuous) return; // en continuo manda el ancla de página, no el reset
    const el = containerRef.current;
    const prev = prevPageRef.current;
    prevPageRef.current = pageNum;
    if (!el || prev === null || prev === pageNum) return;
    el.scrollTop = 0;
  }, [pageNum, continuous]);

  // ---- Cambio de página: fundido corto del texto nuevo ----
  // El texto reflowable también merece un giro sin sobresalto: la página
  // virtual entra con un fundido de 180 ms (nada de teleport). Con
  // `prefers-reduced-motion`, el cambio es directo, como antes.
  const pageRef = useRef<HTMLDivElement>(null);
  const primeraRef = useRef(false);
  const giroPrevioRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pages || continuous) return;
    const el = pageRef.current;
    if (!el) return;
    const previo = giroPrevioRef.current;
    giroPrevioRef.current = pageNum;
    if (!primeraRef.current) {
      primeraRef.current = true;
      return;
    }
    const direccion: 1 | -1 = previo !== null && pageNum < previo ? -1 : 1;
    animarGiroPagina(el, oscuro, direccion);
  }, [pageNum, pages, oscuro, continuous]);

  // ---- Vista continua: anclas por página, salto externo e informe de scroll ----
  // shortcut: sin virtualización (el libro entero en el DOM, como ya viene
  // parseado en memoria); si un libro enorme pesa en el APK, virtualizar por
  // ventana de páginas con el mismo contrato onVisiblePage.
  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const topsRef = useRef<number[]>([]);
  const lastReportedRef = useRef(0);
  const rafRef = useRef(0);

  const measureTops = useCallback(() => {
    topsRef.current = pageRefs.current.filter(Boolean).map((n) => n!.offsetTop);
  }, []);

  // Los offsetTop se miden al montar/cambiar página/tipografía o el ancho:
  // leerlos en cada rAF de scroll era O(N) de layout por frame.
  useEffect(() => {
    if (!continuous || !pages) {
      topsRef.current = [];
      return;
    }
    measureTops();
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureTops);
    ro.observe(el);
    return () => ro.disconnect();
  }, [continuous, pages, fontScale, measureTops]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // salto que NO viene del scroll (riel, cabecera, atajos, restauración):
  // desplaza al ancla de la página. El que viene del scroll ya está ahí.
  useEffect(() => {
    if (!continuous || !pages) return;
    if (pageNum === lastReportedRef.current) return;
    const el = containerRef.current;
    const anchor = pageRefs.current[pageNum - 1];
    if (el && anchor) el.scrollTop = anchor.offsetTop;
  }, [continuous, pages, pageNum]);

  const onScrollContinuous = useCallback(() => {
    if (!continuous || rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const el = containerRef.current;
      if (!el) return;
      if (topsRef.current.length !== (pages?.length ?? 0)) measureTops();
      const tops = topsRef.current;
      if (tops.length === 0) return;
      const pagina = paginaVisibleEnScroll(tops, el.scrollTop, el.clientHeight);
      if (pagina !== lastReportedRef.current) {
        lastReportedRef.current = pagina;
        onVisiblePage?.(pagina);
      }
    });
  }, [continuous, measureTops, onVisiblePage, pages]);

  // ---- Rueda: Ctrl = tamaño de letra; boost configurable para el resto ----
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        // en un libro reflowable, «zoom» es tamaño de letra
        e.preventDefault();
        onFontDelta(e.deltaY < 0 ? 1 : -1);
        return;
      }
      if (wheelBoost === 1) return;
      e.preventDefault();
      el.scrollTop += e.deltaY * wheelBoost;
      el.scrollLeft += e.deltaX * wheelBoost;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [wheelBoost, onFontDelta]);

  const page = pages ? pages[Math.min(pageNum, pages.length) - 1] : null;

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-auto"
      onScroll={(e) => {
        e.stopPropagation();
        onScrollContinuous();
      }}
      data-viewport="pdf"
      data-viewport-kind="epub"
      tabIndex={0}
      aria-label={t("epub.viewport")}
      data-testid="epub-viewport"
    >
      {!pages || !page ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <p className="text-sm">{t("epub.opening")}</p>
        </div>
      ) : (
        <div className={"relative w-full" + (continuous ? "" : " h-full")}>
          {/* frame de contenido: filtros + tinte cálido, igual que la página del PDF */}
          {continuous ? (
            pages.map((p, i) => (
              <div
                key={i}
                ref={(el) => {
                  pageRefs.current[i] = el;
                }}
                className={"epub-page relative" + (i > 0 ? " border-t border-border/40" : "")}
                style={{
                  filter: cssFilter === "none" ? undefined : cssFilter,
                  ["--tp-font-scale" as string]: fontScale,
                }}
                data-testid="epub-page"
                data-page={i + 1}
              >
                <div className="epubLayer" aria-label={t("epub.page", { n: i + 1 })}>
                  <TextBlocks blocks={p.blocks} />
                </div>
                {warmth > 0 && (
                  <div
                    className="pointer-events-none absolute inset-0 z-[3]"
                    style={{
                      background: "rgb(255 158 61)",
                      mixBlendMode: "multiply",
                      opacity: (warmth / 100) * 0.55,
                    }}
                    aria-hidden
                  />
                )}
              </div>
            ))
          ) : (
            <div
              ref={pageRef}
              className="epub-page relative"
              style={{
                filter: cssFilter === "none" ? undefined : cssFilter,
                ["--tp-font-scale" as string]: fontScale,
              }}
              data-testid="epub-page"
              data-page={pageNum}
            >
              <div className="epubLayer" aria-label={t("epub.page", { n: pageNum })}>
                <TextBlocks blocks={page.blocks} />
              </div>

              {warmth > 0 && (
                <div
                  className="pointer-events-none absolute inset-0 z-[3]"
                  style={{
                    background: "rgb(255 158 61)",
                    mixBlendMode: "multiply",
                    opacity: (warmth / 100) * 0.55,
                  }}
                  aria-hidden
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

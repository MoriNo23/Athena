"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { logTelemetry } from "@/lib/telemetry";
import { useImmersiveWake } from "@/hooks/use-immersive-wake";
import { useReaderHotkeys } from "@/hooks/use-reader-hotkeys";
import { useBookExtras } from "@/hooks/use-book-extras";
import { searchSynopsis } from "@/lib/book-metadata";
import { useBookMilestones } from "@/hooks/use-book-milestones";
import { useReadingSession } from "@/hooks/use-reading-session";
import { useFinishBadge, type FinishBadgeInfo } from "@/hooks/use-finish-badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useMilestoneCelebration } from "@/hooks/use-milestone-celebration";
import { usePeekGesture } from "@/hooks/use-peek-gesture";
import { useImmerseHint } from "@/hooks/use-immerse-hint";
import { useFinishEta } from "@/hooks/use-finish-eta";
import { useZoomPreset } from "@/hooks/use-zoom-preset";
import { useFullscreen } from "@/hooks/use-fullscreen";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { useEmbeddedFocus } from "@/hooks/use-embedded-focus";
import { useScrollStep } from "@/hooks/use-scroll-step";
import { usePdfTextMode } from "@/hooks/use-pdf-text-mode";
import { useIsMobile } from "@/hooks/use-mobile";
import { setBackHandler } from "@/lib/back-handler";
import { RailBar } from "@/components/rail/RailBar";
import { PdfViewport } from "@/components/reader/PdfViewport";
import { EpubViewport } from "@/components/reader/EpubViewport";
import { PdfTextView } from "@/components/reader/PdfTextView";
import { ConfigPanel } from "@/components/reader/ConfigPanel";
import { DictionaryPopover } from "@/components/reader/DictionaryPopover";
import { VocabularySheet } from "@/components/reader/VocabularySheet";
import { PagePeek } from "@/components/reader/PagePeek";
import { ModeDock } from "@/components/modes/ModeDock";
import { ReaderHeader } from "@/components/reader/ReaderHeader";
// El stage pesa (pdf.js y el motor epub viven dentro): carga perezosa con
// React.lazy — nada lo pide antes de abrir un libro y los motores no entran
// en el bundle de arranque de la biblioteca.
const ReaderStage = lazy(() => import("@/components/reader/ReaderStage").then((m) => ({ default: m.ReaderStage })));
import { PauseDialog } from "@/components/reader/PauseDialog";
import { TeleprompterOverlay } from "@/components/reader/TeleprompterOverlay";
import { TeleprompterSettingsSheet } from "@/components/reader/TeleprompterSettingsSheet";
import { ShortcutGhost, type ShortcutGhostEntry } from "@/components/reader/ShortcutGhost";
import { useSettings } from "@/lib/settings";
import { useI18n, formatDate } from "@/lib/i18n";
import { useEpubBook } from "@/hooks/use-epub-book";
import { epubPageText, type EpubPage } from "@/core/epub";
import type { TeleprompterBlock } from "@/core/teleprompter";
import { BADGE_TIERS, clampTeleprompterFontScale, archivoUrlDe, TELEPROMPTER_FONT_STEP } from "@/core/types";
import type { BookDTO } from "@/core/types";
import type { RailPosition } from "@/core/types";
import type { BookWithSessions } from "@/hooks/use-library-books";
import { cn } from "@/lib/utils";
import type { PDFDocumentProxy } from "pdfjs-dist";

interface ReaderViewProps {
  /** el lector recibe el libro CON sus sesiones (runtime de /api/books) */
  book: BookWithSessions;
  onBack: () => void;
  /** sincroniza el libro activo (p. ej. hitos individuales) con el estado raíz */
  onBookChange?: (book: BookDTO) => void;
}

/** Estado del lector según formato: EPUB nace del hook, PDF del visor. */
function readerStatus(
  isEpub: boolean,
  epub: { pages: EpubPage[] | null; loading: boolean; error: string | null },
  pdf: { numPages: number; busy: boolean; error: string | null },
  fallbackPages: number
): { numPages: number; busy: boolean; error: string | null } {
  if (isEpub) {
    return { numPages: epub.pages?.length ?? fallbackPages, busy: epub.loading, error: epub.error };
  }
  return pdf;
}

/** Modo del toggle «Página | Texto»: null cuando no hay capa de texto real. */
function pdfModeFor(
  isEpub: boolean,
  hasTextLayer: boolean,
  textMode: boolean
): "page" | "text" | null {
  if (isEpub || !hasTextLayer) return null;
  return textMode ? "text" : "page";
}

/** Propiedades del teleprompter según el dominio activo: página real, texto virtual o EPUB. */
function teleprompterSourceFor(args: {
  isEpub: boolean;
  tpTextMode: boolean;
  doc: PDFDocumentProxy | null;
  tpVirtualBlocks: ((v: number) => Promise<TeleprompterBlock[]>) | undefined;
  epubGetPageBlocks: ((page: number) => Promise<TeleprompterBlock[]>) | undefined;
  textVirtual: number;
  pageNum: number;
  textPages: number;
  numPages: number;
  /** DEBE ser estable entre renders: el motor del teleprompter depende de él */
  onGoToPage: (page: number, opts?: { silent?: boolean }) => void;
}) {
  const {
    isEpub,
    tpTextMode,
    doc,
    tpVirtualBlocks,
    epubGetPageBlocks,
    textVirtual,
    pageNum,
    textPages,
    numPages,
    onGoToPage,
  } = args;
  return {
    doc: isEpub || tpTextMode ? null : doc,
    getPageBlocks: tpTextMode ? tpVirtualBlocks : isEpub ? epubGetPageBlocks : undefined,
    pageNum: tpTextMode ? textVirtual : pageNum,
    numPages: tpTextMode ? textPages : numPages,
    sourceKey: tpTextMode ? "text" : isEpub ? "epub" : "pdf",
    onGoToPage,
  } as const;
}

/** Mapa de teclas del lector para el recordatorio fantasma (pantalla completa) */
function readerGhostEntriesFor(
  t: (k: string) => string,
  toggleKey: string
): ShortcutGhostEntry[] {
  return [
    { keys: "←/→", action: t("ghost.reader.pages") },
    { keys: "↑/↓", action: t("ghost.reader.scroll") },
    { keys: "+/−", action: t("ghost.reader.zoom") },
    { keys: "F", action: t("ghost.reader.fitPage") },
    { keys: "O", action: t("ghost.reader.fitOptimal") },
    { keys: "M", action: t("ghost.reader.fullscreen") },
    ...(toggleKey ? [{ keys: toggleKey.toUpperCase(), action: t("ghost.reader.hideUi") }] : []),
  ];
}

/** Recordatorio de teclas del lector: solo existe en pantalla completa;
    aparece una vez al volver a la pestaña (ver ShortcutGhost). */
function ReaderShortcutGhost(props: {
  isFullscreen: boolean;
  entries: ShortcutGhostEntry[];
}) {
  // Sin pantalla completa real (APK) no hay recordatorio que dar: las teclas
  // del fantasma incluyen M, que ahí ya no hace nada.
  if (!props.isFullscreen) return null;
  return <ShortcutGhost entries={props.entries} testId="reader-shortcut-ghost" />;
}

/** El riel donde lo pida el ajuste: lateral estrecho (64px + %) o franja
    horizontal del borde. Se retira a null si su lado no es el activo — así
    los cuatro condicionales del cuerpo del lector viven en un solo lugar. */
function ReaderRail({
  edge,
  position,
  pct,
  children,
}: {
  edge: RailPosition;
  position: RailPosition;
  pct: number;
  children: React.ReactNode;
}) {
  if (position !== edge) return null;
  if (edge === "left")
    return (
      <aside data-chrome data-chrome-kind="aside" className="flex w-16 flex-col border-r border-border/60 bg-card/40 py-5">
        <div className="min-h-0 flex-1">{children}</div>
        <div className="mt-3 text-center text-xs tabular-nums text-muted-foreground">
          {pct}%
        </div>
      </aside>
    );
  if (edge === "right")
    return (
      <aside data-chrome data-chrome-kind="aside" className="flex w-16 flex-col border-l border-border/60 bg-card/40 py-5">
        <div className="min-h-0 flex-1">{children}</div>
        <div className="mt-3 text-center text-xs tabular-nums text-muted-foreground">
          {pct}%
        </div>
      </aside>
    );
  if (edge === "top")
    return (
      <div data-chrome data-chrome-kind="railbar" className="border-b border-border/60 bg-card/40 px-4 pb-4 pt-3 sm:px-10">
        {children}
      </div>
    );
  return (
    <div data-chrome data-chrome-kind="railbar" className="chrome-safe-bottom border-t border-border/60 bg-card/40 px-4 pb-4 pt-2 sm:px-10">
      {children}
    </div>
  );
}

export function ReaderView({ book, onBack, onBookChange }: ReaderViewProps) {
  const { toast } = useToast();
  const { t, lang } = useI18n();
  const esMovil = useIsMobile();
  const rail = useSettings((s) => s.rail);
  const dailyGoal = useSettings((s) => s.reading.dailyGoal);
  const scrollStepPct = useSettings((s) => s.reading.scrollStepPct);
  const readerFont = useSettings((s) => s.reading.font);
  const setReading = useSettings((s) => s.setReading);
  const toggleKey = useSettings((s) => s.immersion.toggleKey);
  const vocabularyCount = useSettings((s) => s.vocabulary.length);
  const immersion = useSettings((s) => s.immersion);
  const tpFontScale = useSettings((s) => s.teleprompter.fontScale);
  const setTeleprompter = useSettings((s) => s.setTeleprompter);

  /** EPUB: el libro reflowable se lee en páginas virtuales de texto */
  const isEpub = book.filePath.toLowerCase().endsWith(".epub");
  // libros de carpeta: el fichero real viaja por el stream de la API; subidos: /uploads
  const origenUrl = archivoUrlDe(book);
  const epub = useEpubBook(isEpub ? origenUrl : null);

  // Hitos individuales del libro (null → hereda el global)
  const segments = Math.max(2, Math.min(40, book.milestones ?? rail.segments));

  // En móvil el riel lateral (64px de columna + %) se come la pantalla y el
  // pulgar no lo alcanza: la posición left/right se recoloca ARRIBA en
  // horizontal. El ajuste del riel manda en escritorio (≥768px).
  const railPos: RailPosition =
    esMovil && (rail.position === "left" || rail.position === "right") ? "top" : rail.position;

  // Estado del visor de PDF: para EPUB se deriva del hook (sin espejos en efectos)
  const [pdfNumPages, setPdfNumPages] = useState(book.totalPages);
  const [pageNum, setPageNum] = useState(book.currentPage);
  const [pdfBusy, setPdfBusy] = useState(true);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [vocabOpen, setVocabOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [tpOpen, setTpOpen] = useState(false);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);

  // ---------- Inmersión (ocultar UI por inactividad del mouse o con la tecla) ----------
  const [chromeHidden, setChromeHidden] = useState(false);
  const chromeHiddenRef = useRef(false);
  const hiddenByKeyRef = useRef(false); // la UI la escondió la tecla: el mouse no la despierta
  const wakeRearmRef = useRef<(() => void) | null>(null);
  const pointerOnChromeRef = useRef(false);
  const overlaysOpenRef = useRef(false);
  const pageNumRef = useRef(book.currentPage);

  const { extras, extrasRef, bookRef, patchExtras, dockOpen, setDockOpen, modes } = useBookExtras({
    book,
    onBookChange,
  });

  const status = readerStatus(
    isEpub,
    { pages: epub.pages, loading: epub.loading, error: epub.error },
    { numPages: pdfNumPages, busy: pdfBusy, error: pdfError },
    book.totalPages
  );
  const { numPages, busy, error } = status;

  /** Libros de carpeta (EPUB y PDF opacos) se escanean con totalPages=0: al
      primer abrir, cuando el motor ya conoce el número real, se aprende UNA
      vez en la BD — nunca se toca el fichero del libro. */
  const paginasAprendidasRef = useRef(false);
  useEffect(() => {
    if (paginasAprendidasRef.current) return;
    if (book.totalPages > 0 || !numPages || numPages <= 0) return;
    void fetch(`/api/books/${book.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ totalPages: numPages }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { book?: BookDTO } | null) => {
        if (data?.book) onBookChange?.(data.book);
        // solo tras responder: si el PATCH falló, la bandera queda libre y
        // el próximo abrir reintenta (un fallo no deja totalPages en 0)
        paginasAprendidasRef.current = true;
      })
      .catch(() => {});
  }, [book.totalPages, numPages, book.id, onBookChange]);

  const {
    sessionSeconds,
    todayStats,
    bookPagesToday,
    pauseArmed,
    pauseDialogOpen,
    pauseDraft,
    setPauseDraft,
    dismissPause,
    openPauseDialog,
    flushSave,
    cancelScheduledSave,
    scheduleSave,
    turn,
    markPageRead,
  } = useReadingSession({
    bookId: book.id,
    initialPage: book.currentPage,
    currentPage: pageNum,
    // En el teleprompter la página se marca al llegar a su última línea, no
    // por permanencia: a velocidad lenta 15 s no son ni un cuarto de página.
    dwellEnabled: !tpOpen,
    pauseEnabled: modes.toggles.naturalPauses,
    pauseMinutes: modes.pauseMinutes,
  });

  // Sinopsis automática al abrir: solo si hay título y aún no hay sinopsis.
  // La clave del ref evita repetir la búsqueda en cada tick del cronómetro;
  // si falla, se reintenta al volver a abrir el libro, nunca en bucle.
  const sinopsisBuscadaRef = useRef<string | null>(null);
  useEffect(() => {
    if (!book.title || extras.synopsis) return;
    const key = `${book.id}:${book.title}:${book.author ?? ""}`;
    if (sinopsisBuscadaRef.current === key) return;
    sinopsisBuscadaRef.current = key;
    let alive = true;
    void searchSynopsis(book.title, book.author ?? "").then((hit) => {
      if (alive && hit) patchExtras({ synopsis: hit });
    });
    return () => {
      alive = false;
    };
  }, [book.id, book.title, book.author, extras.synopsis, patchExtras]);

  // Pantalla de fin persistente (F15): el toast se va, el cierre se queda.
  const [finishSheet, setFinishSheet] = useState<FinishBadgeInfo | null>(null);
  useEffect(() => {
    // La hoja de fin vive fuera del overlay (z-50): si el libro termina en el
    // teleprompter, cerramos el modo para que la hoja quede visible y el
    // teclado deje de ser del overlay.
    if (finishSheet && tpOpen) setTpOpen(false);
  }, [finishSheet, tpOpen]);
  // Hoja de ajustes del teleprompter: única casa (overlay y ConfigPanel la abren)
  const [tpSettingsOpen, setTpSettingsOpen] = useState(false);

  const readerFormat = book.filePath.toLowerCase().endsWith(".epub") ? "epub" : "pdf";
  const tpStartedAtRef = useRef(0);
  useEffect(() => {
    logTelemetry("reader_open", { format: readerFormat, pages: book.totalPages });
  }, [book.id, readerFormat, book.totalPages]);
  useEffect(() => {
    if (tpOpen) {
      tpStartedAtRef.current = Date.now();
      logTelemetry("teleprompter_open", { format: readerFormat, pages: book.totalPages });
    } else if (tpStartedAtRef.current > 0) {
      logTelemetry("teleprompter_close", {
        seconds: Math.round((Date.now() - tpStartedAtRef.current) / 1000),
      });
      tpStartedAtRef.current = 0;
    }
  }, [tpOpen, readerFormat, book.totalPages]);
  // Remontar el visor PDF al reintentar tras un error (stage.tryAgain)
  const [viewerEpoch, setViewerEpoch] = useState(0);
  // Lanzar el OCR desde el teleprompter en páginas escaneadas (tp.openOcr)
  const [ocrEpoch, setOcrEpoch] = useState(0);
  const { registerFinish } = useFinishBadge({
    bookId: book.id,
    bookTitle: book.title,
    bookRef,
    onBookChange,
    onBadge: setFinishSheet,
  });

  const handleFinish = useCallback(() => {
    void registerFinish();
  }, [registerFinish]);

  // Pendiente de metadatos: se completa AQUÍ (título/autor) y se reintenta el
  // fin — sin expulsar a la biblioteca ni perder el cierre (A7)
  const [pendingTitle, setPendingTitle] = useState("");
  const [pendingAuthor, setPendingAuthor] = useState("");
  const [pendingSaving, setPendingSaving] = useState(false);
  const [pendingError, setPendingError] = useState(false);
  const pendingKind = finishSheet?.kind === "pending";
  useEffect(() => {
    if (!pendingKind) return;
    setPendingTitle(book.title ?? "");
    setPendingAuthor(book.author ?? "");
    setPendingError(false);
  }, [pendingKind, book.id, book.title, book.author]);

  const savePendingMeta = useCallback(async () => {
    const title = pendingTitle.trim();
    if (!title || pendingSaving) return;
    setPendingSaving(true);
    setPendingError(false);
    try {
      const res = await fetch(`/api/books/${book.id}/meta`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, author: pendingAuthor.trim() || null, dailyGoal: book.dailyGoal ?? null }),
      });
      const data = (await res.json().catch(() => null)) as { book?: BookDTO } | null;
      if (!res.ok || !data?.book) throw new Error("meta");
      onBookChange?.(data.book);
      void registerFinish(true);
    } catch {
      setPendingError(true);
    } finally {
      setPendingSaving(false);
    }
  }, [book.id, book.dailyGoal, pendingTitle, pendingAuthor, pendingSaving, onBookChange, registerFinish]);

  const { commit: commitMilestones } = useMilestoneCelebration({
    bookTotalPages: book.totalPages,
    bookCurrentPage: book.currentPage,
    numPages,
    segments,
    celebrate: rail.celebrate,
    bookTitle: book.title,
    onFinish: handleFinish,
  });

  const goToPage = useCallback(
    (target: number, opts?: { silent?: boolean; noPause?: boolean }) => {
      if (numPages < 1) return; // motor aún cargando: sin clamp, la página 0 sería un spinner eterno
      const clamped = Math.min(Math.max(1, Math.round(target)), numPages);
      const prev = pageNumRef.current;
      if (clamped === prev) return;
      pageNumRef.current = clamped;
      setPageNum(clamped);
      const silent = opts?.silent ?? false;
      turn(clamped, prev, silent, () => extrasRef.current.pause?.recap ?? "", opts?.noPause ?? false);
      commitMilestones(clamped, silent);
      scheduleSave(clamped);
    },
    [numPages, setPageNum, turn, commitMilestones, scheduleSave, extrasRef]
  );

  // ---------- Modo texto del PDF (Página | Texto) ----------
  // El toggle solo se ofrece con capa de texto real y el modo se recuerda en el
  // libro (`extras.readerMode`). El visor de páginas queda montado debajo
  // (tapado) para no perder el documento ni sus paneles. El dominio completo
  // del reflujo (sondeo de capa, extracción, paginación y navegación virtual)
  // vive en el hook `use-pdf-text-mode`.
  const {
    hasTextLayer,
    textMode,
    textReady,
    textTotal,
    textIndex,
    textVirtual,
    waitingReal,
    goToVirtual,
    jumpOutsideText,
    setPdfReadingMode,
    tpTextMode,
    tpVirtualBlocks,
    textEmptyNotice,
  } = usePdfTextMode({
    book,
    doc,
    isEpub,
    pageNum,
    goToPage,
    patchExtras,
    readerMode: extras.readerMode,
  });

  const silentJumpTo = useCallback(
    (p: number) => jumpOutsideText(p, { silent: true }),
    [jumpOutsideText]
  );

  /**
   * Giro de página del teleprompter. Los giros CUENTAN como lectura (páginas de
   * hoy, hitos, fin de libro) en PDF, EPUB y modo texto; sin diálogo de pausa
   * (quedaría tras la capa inmersiva). IMPORTANTE: `useCallback` — el motor del
   * teleprompter lo tiene entre sus dependencias, y el lector se re-renderiza
   * cada segundo (cronómetro): una identidad nueva por render reiniciaba el
   * temporizador de las pausas largas (títulos) y el Auto se quedaba clavado.
   */
  const tpGoToPage = useCallback(
    (page: number, opts?: { silent?: boolean }) => {
      const o = { silent: opts?.silent ?? false, noPause: true };
      if (tpTextMode) goToVirtual(page, o);
      else jumpOutsideText(page, o);
    },
    [tpTextMode, goToVirtual, jumpOutsideText]
  );

  /**
   * Fuente del teleprompter: un objeto NUEVO por render volvía a pintar miles
   * de spans cada segundo (el cronómetro de la sesión re-difiere el árbol).
   * Memoizado por sus entradas reales, el overlay no se entera del tick.
   */
  const tpSource = useMemo(
    () =>
      teleprompterSourceFor({
        isEpub,
        tpTextMode,
        doc,
        tpVirtualBlocks,
        epubGetPageBlocks: epub.getPageBlocks,
        textVirtual,
        pageNum,
        textPages: textIndex?.pages.length ?? 0,
        numPages,
        onGoToPage: tpGoToPage,
      }),
    [isEpub, tpTextMode, doc, tpVirtualBlocks, epub.getPageBlocks, textVirtual, pageNum, textIndex, numPages, tpGoToPage]
  );
  const tpClose = useCallback(() => setTpOpen(false), [setTpOpen]);

  /** Extracto de texto de la página p para el carrusel peek (EPUB). */
  const epubTextPreview = useCallback(
    (p: number) => {
      const pages = epub.pages;
      if (!pages) return "";
      const page = pages[Math.min(Math.max(1, p), pages.length) - 1];
      return epubPageText(page);
    },
    [epub.pages]
  );

  // ---------- Peek: carrusel de páginas desde el borde inferior ----------
  const peek = usePeekGesture({
    initialPage: book.currentPage,
    numPages,
    getPage: () => pageNumRef.current,
    onJump: silentJumpTo,
  });

  /** Selección desde el carrusel peek: callback estable (el gesto reengancha
      su listener de teclas con cada identidad nueva, y el lector re-renderiza
      cada segundo por el cronómetro de la sesión). */
  const { peekOpen, setPeek: setPeekOpen } = peek;
  const peekSelectPage = useCallback(
    (p: number) => {
      setPeekOpen(false);
      silentJumpTo(p);
    },
    [setPeekOpen, silentJumpTo]
  );

  // ---------- Back de Android: la web decide qué cerrar ----------
  // Sin esto el atrás terminaba la actividad siempre (Capacitor no registra
  // OnBackPressedCallback). Orden de prioridad: lo más encima en la pila de
  // interfaz primero; si no hay nada, vuelve a la biblioteca.
  useEffect(() => {
    setBackHandler(() => {
      if (peekOpen) {
        setPeekOpen(false);
        return true;
      }
      if (tpOpen) {
        setTpOpen(false);
        return true;
      }
      if (dockOpen) {
        setDockOpen(false);
        return true;
      }
      if (panelOpen) {
        setPanelOpen(false);
        return true;
      }
      if (vocabOpen) {
        setVocabOpen(false);
        return true;
      }
      if (syncOpen) {
        setSyncOpen(false);
        return true;
      }
      if (pauseDialogOpen) {
        dismissPause();
        return true;
      }
      onBack();
      return true;
    });
    return () => setBackHandler(null);
  }, [
    peekOpen,
    setPeekOpen,
    tpOpen,
    setTpOpen,
    dockOpen,
    setDockOpen,
    panelOpen,
    setPanelOpen,
    vocabOpen,
    setVocabOpen,
    syncOpen,
    setSyncOpen,
    pauseDialogOpen,
    dismissPause,
    onBack,
  ]);

  // ---------- Zoom ----------
  const {
    setBaseWidth,
    setBaseHeight,
    setContainerW,
    setContainerH,
    effectiveScale,
    activeZoom,
    fitMode,
    zoomBy,
    applyZoomPreset,
  } = useZoomPreset();

  /** Tamaño de letra del lector (EPUB): mismo multiplicador global que el modo cinematográfico */
  const fontDelta = useCallback(
    (dir: 1 | -1) => {
      setTeleprompter({ fontScale: clampTeleprompterFontScale(tpFontScale + dir * TELEPROMPTER_FONT_STEP) });
    },
    [tpFontScale, setTeleprompter]
  );

  // Dominio reflow (EPUB nativo o modo texto del PDF): en él «zoom» = tamaño
  // de letra y los presets del visor de PDF no aplican.
  const reflowMode = isEpub || textMode;

  // En EPUB o modo texto, «zoom» = tamaño de letra (teclas +/− y Ctrl+rueda)
  const hotkeyZoomBy = useCallback(
    (factor: number) => {
      if (reflowMode) fontDelta(factor > 1 ? 1 : -1);
      else zoomBy(factor);
    },
    [reflowMode, fontDelta, zoomBy]
  );
  const noopPreset = useCallback(() => {}, []);
  const noopZoomBy = useCallback(() => {}, []);

  // ---------- Pantalla completa ----------
  // `disponible` es false en el APK: el WebView ya ocupa toda la pantalla y no
  // hay barras del navegador que esconder, así que ni el botón ni la tecla M
  // se pintan (ver src/lib/plataforma.ts).
  const { isFullscreen, toggleFullscreen, disponible: fullscreenDisponible } = useFullscreen();

  // Pantalla despierta mientras la lectura está en pantalla completa.
  useWakeLock(isFullscreen);

  // ---------- Inmersión: la UI se desvanece si el mouse queda quieto ----------
  useEffect(() => {
    overlaysOpenRef.current =
      panelOpen || pauseDialogOpen || vocabOpen || peek.peekOpen || syncOpen;
  }, [panelOpen, pauseDialogOpen, vocabOpen, peek.peekOpen, syncOpen]);

  // Inmersión: oculta tras idleSeconds; SOLO el mouse despierta (teclas/rueda ejecutan en silencio).
  // Si la UI la ocultó la tecla, el mouse NO la despierta: la misma tecla la devuelve.
  useImmersiveWake({
    enabled: immersion.enabled,
    idleSeconds: immersion.idleSeconds,
    chromeHiddenRef,
    hiddenByKeyRef,
    pointerOnChromeRef,
    overlaysOpenRef,
    setChromeHidden,
    rearmRef: wakeRearmRef,
  });

  // ---------- Pista única de inmersión (P0 #2, extraída a hook): la primera
  // vez POR DISPOSITIVO que el chrome se esconde solo, cómo vuelve. El encendido
  // es solo por auto-ocultado de inactividad — el mensaje «mover el mouse»
  // sería falso si la UI la escondió la tecla (ahí el mouse no despierta).
  const immerseHint = useImmerseHint(chromeHidden, hiddenByKeyRef, `riel-immerse-hint-${book.id}`);
  // Pista de inmersión según el puntero real: en táctil «mover el mouse» es
  // un consejo imposible — el tap es el que despierta el chrome (hook).
  const coarsePointer = useMemo(
    () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true,
    []
  );

  // ---------- Pista del peek en táctil (P2): el borde inferior hojea el libro,
  // pero su pista solo existía con :hover — para el dedo, nunca. Se anuncia
  // una vez por sesión (toast de 4 s); después, el :active del CSS la mantiene
  // visible mientras el dedo pisa la zona. Mismo patrón que la pista de
  // inmersión: encendido con reloj de 0 ms (fuera del commit) y retiro con su
  // propio efecto — así StrictMode, que monta doble, no deja el toast colgado.
  const [peekHintToast, setPeekHintToast] = useState(false);
  useEffect(() => {
    if (!coarsePointer) return;
    const fire = window.setTimeout(() => {
      try {
        if (window.sessionStorage.getItem("athena.peekHintSeen") === "1") return;
        window.sessionStorage.setItem("athena.peekHintSeen", "1");
      } catch {
        // sessionStorage vetado (navegación privada): se anuncia igual
      }
      setPeekHintToast(true);
    }, 0);
    return () => window.clearTimeout(fire);
  }, [coarsePointer]);
  useEffect(() => {
    if (!peekHintToast) return;
    const retire = window.setTimeout(() => setPeekHintToast(false), 4000);
    return () => window.clearTimeout(retire);
  }, [peekHintToast]);

  // ---------- Inmersión manual: la tecla configurada oculta/muestra la UI al instante ----------
  const toggleHideUi = useCallback(() => {
    if (chromeHiddenRef.current) {
      // mostrar de nuevo y rearmar el auto-ocultado por inactividad
      hiddenByKeyRef.current = false;
      chromeHiddenRef.current = false;
      setChromeHidden(false);
      wakeRearmRef.current?.();
    } else {
      // con paneles/diálogos abiertos no escondemos nada por tecla — y se dice (F30)
      if (overlaysOpenRef.current) {
        toast({ title: t("rv.closePanelsFirst"), duration: 2500 });
        return;
      }
      hiddenByKeyRef.current = true;
      chromeHiddenRef.current = true;
      setChromeHidden(true);
    }
  }, [setChromeHidden, toast, t]);

  // ---------- Salto vertical con ↑/↓ (fracción del visor configurable) ----------
  const scrollByStep = useScrollStep(scrollStepPct);

  // Atajos de teclado del lector (hook dedicado, spec crapper).
  // En modo texto, la unidad de navegación es la página VIRTUAL.
  useReaderHotkeys({
    goToPage: textMode ? goToVirtual : goToPage,
    pageNum: textMode ? textVirtual : pageNum,
    zoomBy: hotkeyZoomBy,
    toggleFullscreen,
    applyZoomPreset: reflowMode ? noopPreset : applyZoomPreset,
    peekOpenRef: peek.peekOpenRef,
    scrollByStep,
    toggleHideUi,
    toggleKey,
  });

  // ---------- Foco del teclado en contextos embebidos (preview en iframe) ----------
  const embeddedNoFocus = useEmbeddedFocus();

  // ---------- Hitos individuales del libro ----------
  const { patchBook } = useBookMilestones({ book, onBookChange });

  // ---------- "¿En qué día acabo este libro?" (a mi ritmo real) ----------
  const etaDate = useFinishEta({ bookId: book.id, livePage: pageNum, totalPages: numPages });
  const etaLabel = etaDate ? t("reader.eta", { date: formatDate(etaDate, lang) }) : null;

  const handleDocReady = useCallback(
    (n: number, w: number, h: number) => {
      setPdfNumPages(n);
      setBaseWidth(w);
      setBaseHeight(h);
    },
    [setPdfNumPages, setBaseWidth, setBaseHeight]
  );

  const railNode = (
    <RailBar
      totalPages={numPages}
      currentPage={numPages > 0 ? Math.min(pageNum, numPages) : pageNum}
      settings={{ ...rail, segments }}
      onSeek={silentJumpTo}
    />
  );

  // Clampear: pageNum puede venir en unidades de libro contra páginas
  // virtuales EPUB (o de una edición anterior más larga) — un % >100 miente.
  const pct = numPages > 0 ? Math.min(100, Math.max(0, Math.round((pageNum / numPages) * 100))) : 0;
  const sessionMin = Math.floor(sessionSeconds / 60);
  // «Hoy» de ESTE libro (base de montaje + contador vivo) contra su meta efectiva:
  // la meta propia del libro manda; sin ella, el mínimo global de ajustes.
  const effectiveGoal = book.dailyGoal ?? dailyGoal;
  const todayPagesShown = bookPagesToday; // vivo durante la sesión: sube con cada giro contable

  // Mapa de teclas del lector para el recordatorio fantasma (pantalla completa)
  const readerGhostEntries = useMemo(() => readerGhostEntriesFor(t, toggleKey), [t, toggleKey]);

  // Lectura dual activa: toggle + PDF compañero cargado
  const dualActive = modes.toggles.dualRead && !!book.companionPath && !!book.companionPages;
  const dockVisible = dockOpen;

  // Hoja móvil del dock: también responde a Escape (un role="dialog" que
  // ignora el teclado es un diálogo a medias). Si dentro hay un popover de
  // Radix abierto, el Escape es suyo: que lo cierre solo a él.
  useEffect(() => {
    if (!dockOpen || !esMovil) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector("[data-radix-popper-content-wrapper]")) return;
      setDockOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dockOpen, esMovil, setDockOpen]);

  const takePause = () => {
    const recap = pauseDraft.trim() || extrasRef.current.pause?.recap || "";
    patchExtras({ pause: { recap, pausesTaken: (extrasRef.current.pause?.pausesTaken ?? 0) + 1 } });
    dismissPause();
    toast({
      title: t("rv.pauseToastTitle"),
      description: t("rv.pauseToastBody"),
      duration: 3500,
    });
  };

  const pdfViewport = (
    <PdfViewport
      key={`${book.filePath}#${viewerEpoch}`}
      filePath={origenUrl}
      pageNum={pageNum}
      scale={effectiveScale}
      onDocReady={handleDocReady}
      onContainerWidth={setContainerW}
      onContainerHeight={setContainerH}
      bleed={fitMode}
      center={activeZoom === "page"}
      onZoomGesture={zoomBy}
      onBusyChange={setPdfBusy}
      onError={setPdfError}
      onDoc={setDoc}
      suspended={textMode}
      autoOcrEpoch={ocrEpoch}
    />
  );

  // Cierre pendiente: nombrar el campo exacto que le falta al libro (la regla de la insignia)
  const pendingMissing = [
    !(book.title ?? "").trim() ? t("fb.pendingFieldTitle") : null,
    !(book.author ?? "").trim() ? t("fb.pendingFieldAuthor") : null,
  ].filter(Boolean) as string[];
  const pendingMissingSuffix =
    pendingMissing.length > 0 ? ` ${t("fb.pendingNeedsFields", { fields: pendingMissing.join(", ") })}` : "";

  // Modo texto: reflujo sobre el visor de páginas (que sigue montado debajo)
  const pdfTextView = (
    <PdfTextView
      index={textIndex}
      virtualPage={textVirtual}
      waitingReal={waitingReal}
      notice={textEmptyNotice}
      ready={textReady}
      total={textTotal}
      fontScale={tpFontScale}
      onFontDelta={fontDelta}
    />
  );

  // EPUB: visor de páginas virtuales (el zoom de PDF no aplica; la letra manda)
  // En vista continua el scroll manda la página y pasa por el mismo contable
  // que girar: hitos, pausa natural y fin de libro.
  const epubContinuous = useSettings((s) => s.reading.epubContinuous);
  const onVisiblePageContinuous = useCallback(
    (p: number) => {
      if (p === pageNumRef.current) return;
      const prev = pageNumRef.current;
      pageNumRef.current = p;
      setPageNum(p);
      turn(p, prev, false, () => extrasRef.current.pause?.recap ?? "", false);
      commitMilestones(p, false);
      scheduleSave(p);
    },
    [scheduleSave, turn, commitMilestones],
  );
  const epubViewport = (
    <EpubViewport
      key={book.filePath}
      pages={epub.pages}
      pageNum={pageNum}
      fontScale={tpFontScale}
      onFontDelta={fontDelta}
      continuous={epubContinuous}
      onVisiblePage={onVisiblePageContinuous}
    />
  );

  const viewport = isEpub ? epubViewport : pdfViewport;

  return (
    <div
      data-reader-font={readerFont}
      className={cn(
        "lector-marco flex flex-col overflow-hidden",
        chromeHidden && "chrome-immersed"
      )}
    >
      {/* Riel superior (se retira a null si el ajuste lo pone en otro lado) */}
      <ReaderRail edge="top" position={railPos} pct={pct}>{railNode}</ReaderRail>

      <div className="flex min-h-0 flex-1">
        {/* Riel lateral izquierdo (en móvil el ajuste lateral recala arriba) */}
        <ReaderRail edge="left" position={railPos} pct={pct}>{railNode}</ReaderRail>

        <div className="flex min-w-0 flex-1 flex-col">
          <ReaderHeader
            book={book}
            numPages={numPages}
            pageNum={pageNum}
            goToPage={jumpOutsideText}
            onBack={onBack}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
            canFullscreen={fullscreenDisponible}
            effectiveScale={effectiveScale}
            activeZoom={activeZoom}
            onZoomBy={isEpub ? noopZoomBy : zoomBy}
            onPreset={isEpub ? noopPreset : applyZoomPreset}
            isEpub={isEpub}
            epubFontScale={tpFontScale}
            onEpubFontDelta={fontDelta}
            pdfMode={pdfModeFor(isEpub, hasTextLayer, textMode)}
            onPdfModeChange={setPdfReadingMode}
            readerFont={readerFont}
            onReaderFontChange={(f) => setReading({ font: f })}
            dockVisible={dockVisible}
            onToggleDock={() => setDockOpen((v) => !v)}
            tpOpen={tpOpen}
            onToggleTeleprompter={() => setTpOpen((v) => !v)}
            vocabularyCount={vocabularyCount}
            onOpenVocabulary={() => setVocabOpen(true)}
            todayStreak={todayStats.streak}
            pagesToday={todayPagesShown}
            dailyGoal={effectiveGoal}
            sessionMinutes={sessionMin}
            etaLabel={etaLabel}
            onOpenSettings={() => setPanelOpen(true)}
            syncOpen={syncOpen}
            onSyncOpenChange={setSyncOpen}
            currentPageRef={pageNumRef}
            onSilentJump={silentJumpTo}
            onCancelScheduledSave={cancelScheduledSave}
            onFlushSave={(p) => void flushSave(p)}
          />

          {/* --- Visor + dock de modos --- */}
          <div className="flex min-h-0 flex-1">
            <Suspense fallback={<div className="flex flex-1 items-center justify-center text-sm text-muted-foreground" role="status">{t("common.loading")}</div>}>
              <ReaderStage
                error={error}
                onBack={onBack}
                onRetry={() => {
                  if (isEpub) {
                    epub.retry();
                  } else {
                    setPdfError(null);
                    setViewerEpoch((e) => e + 1);
                  }
                }}
                dualActive={dualActive}
                book={book}
                pageNum={pageNum}
                numPages={numPages}
                viewport={viewport}
                overlay={textMode ? pdfTextView : undefined}
                pauseArmed={pauseArmed}
                pauseDialogOpen={pauseDialogOpen}
                onOpenPause={() => openPauseDialog(() => extrasRef.current.pause?.recap ?? "")}
              />
            </Suspense>

            {/* Dock de modos de lectura: en escritorio, panel lateral de la
                casa; en móvil, hoja inferior a pantalla ancha — el panel de
                352px empujaba el libro fuera del viewport del teléfono y el
                teleprompter quedaba inalcanzable. */}
            {dockVisible && !esMovil && (
              <div data-chrome data-chrome-kind="dock" className="flex min-h-0 shrink-0">
                <ModeDock
                  book={book}
                  onBookChange={onBookChange}
                  extras={extras}
                  onPatch={patchExtras}
                  goToPage={silentJumpTo}
                  pageNum={pageNum}
                  numPages={numPages}
                  doc={isEpub ? null : doc}
                  epubChapters={isEpub ? epub.chapters : undefined}
                  sessionSeconds={sessionSeconds}
                  onClose={() => setDockOpen(false)}
                />
              </div>
            )}
            {dockVisible && esMovil && (
              <div data-chrome data-dock-sheet className="fixed inset-0 z-50 flex items-end" role="dialog" aria-label={t("dock.title")} data-testid="mode-dock-sheet">
                {/* Fondo: etiqueta propia (repetir closeAria duplicaba el nombre
                    accesible del botón de cierre del panel) */}
                <button
                  className="absolute inset-0 cursor-default bg-black/45"
                  onClick={() => setDockOpen(false)}
                  aria-label={t("dock.backdropAria")}
                  tabIndex={-1}
                />
                <div className="relative flex h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t-2 border-[var(--ink)] bg-card pb-[env(safe-area-inset-bottom)] shadow-2xl">
                  {/* Asa VISIBLE y táctil: la ruta más rápida para cerrar la hoja
                      (44px de alto con tap-44, no solo 8px de dibujo) */}
                  <button
                    className="tap-44 flex w-full shrink-0 items-center justify-center py-3"
                    onClick={() => setDockOpen(false)}
                    aria-label={t("dock.handleAria")}
                    data-testid="mode-dock-handle"
                  >
                    <span className="h-2 w-12 rounded-full bg-muted-foreground/50" aria-hidden />
                  </button>
                  <ModeDock
                    book={book}
                    onBookChange={onBookChange}
                    extras={extras}
                    onPatch={patchExtras}
                    goToPage={silentJumpTo}
                    pageNum={pageNum}
                    numPages={numPages}
                    doc={isEpub ? null : doc}
                    epubChapters={isEpub ? epub.chapters : undefined}
                    sessionSeconds={sessionSeconds}
                    onClose={() => setDockOpen(false)}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Riel lateral derecho (en móvil el ajuste lateral recala arriba) */}
        <ReaderRail edge="right" position={railPos} pct={pct}>{railNode}</ReaderRail>
      </div>

      {/* Riel inferior */}
      <ReaderRail edge="bottom" position={railPos} pct={pct}>{railNode}</ReaderRail>

      {/* Zona caliente inferior: presionar + arrastrar hacia arriba = hojear páginas */}
      <div
        className="peek-hotzone fixed inset-x-0 bottom-0 z-40 h-6 select-none"
        onPointerDown={peek.onPeekDown}
        onPointerMove={peek.onPeekMove}
        onPointerUp={peek.onPeekUp}
        onPointerCancel={peek.onPeekCancel}
        data-testid="peek-hotzone"
      >
        <div
          className={`peek-hint pointer-events-none absolute inset-x-0 bottom-0.5 mx-auto w-fit rounded-full border border-border/60 bg-card/90 px-3 py-0.5 text-xs text-muted-foreground shadow-lg backdrop-blur transition-opacity duration-300 ${
            peekHintToast ? "opacity-100" : "opacity-0"
          }`}
          data-testid="peek-hint"
        >
          {t("rv.peekHint")}
        </div>
      </div>

      {/* Carrusel de páginas (peek): miniaturas de PDF o extractos de texto EPUB */}
      <PagePeek
        open={peek.peekOpen}
        doc={isEpub ? null : doc}
        textPreview={isEpub ? epubTextPreview : undefined}
        totalPages={numPages}
        sel={peek.peekSel}
        originPage={pageNum}
        onSelect={peekSelectPage}
        onScrub={peek.setPeekSel}
        onCancel={peek.onPeekCancel}
      />

      <ConfigPanel
        open={panelOpen}
        onOpenChange={setPanelOpen}
        book={book}
        onPatchBook={patchBook}
        onOpenTeleprompterSettings={() => setTpSettingsOpen(true)}
      />

      {/* Diccionario por selección de palabra (se cierra al cambiar de página vía key) */}
      <DictionaryPopover
        key={`dict-${pageNum}`}
        enabled={modes.toggles.dictionary}
        bookId={book.id}
        bookTitle={book.title}
        page={pageNum}
      />

      {/* Vocabulario global */}
      <VocabularySheet open={vocabOpen} onOpenChange={setVocabOpen} />

      {/* Diálogo de pausa en corte natural */}
      <PauseDialog
        open={pauseDialogOpen}
        pageNum={pageNum}
        pauseMinutes={modes.pauseMinutes}
        draft={pauseDraft}
        onDraftChange={setPauseDraft}
        onClose={dismissPause}
        onTake={takePause}
      />

      {/* Modo teleprompter: la página se enciende letra a letra a pantalla
          completa, con su propia inmersión y pantalla completa. En modo texto
          lo alimentan las páginas VIRTUALES del PDF (mismo contrato que el
          EPUB); en modo página, las páginas reales. */}
      {tpOpen && (
        <TeleprompterOverlay
          book={book}
          {...tpSource}
          onClose={tpClose}
          onPageRead={markPageRead}
          todayPages={todayPagesShown}
          todayGoal={effectiveGoal}
          tpSettingsOpen={tpSettingsOpen}
          onTpSettingsOpenChange={setTpSettingsOpen}
          onOpenOcr={() => {
            tpClose();
            setOcrEpoch((e) => e + 1);
          }}
        />
      )}

      {/* Ajustes del teleprompter: una sola casa, abierta desde el overlay o ConfigPanel */}
      <TeleprompterSettingsSheet open={tpSettingsOpen} onOpenChange={setTpSettingsOpen} book={book} />

      {/* Aviso de foco embebido: teclado inactivo hasta click dentro de la app */}
      {embeddedNoFocus && (
        <div
          className="pointer-events-none fixed bottom-3 left-1/2 z-50 -translate-x-1/2 rounded-full border border-primary/40 bg-card/95 px-3 py-1 text-xs text-foreground shadow-lg backdrop-blur"
          data-testid="kbd-focus-hint"
        >
          {t("rv.kbdHint")}
        </div>
      )}

      {/* Pista única de inmersión: la primera vez que el chrome se esconde
          solo, cómo vuelve (retirada a los ~4 s o al despertar) */}
      {immerseHint && chromeHidden && (
        <div
          className="pointer-events-none fixed bottom-3 left-1/2 z-50 -translate-x-1/2 rounded-full border border-primary/40 bg-card/95 px-3 py-1 text-xs text-foreground shadow-lg backdrop-blur"
          data-testid="immerse-hint"
        >
          {t(coarsePointer ? "rv.immerseHintTouch" : "rv.immerseHint")}
        </div>
      )}

      {/* Recordatorio de teclas del lector: solo existe en pantalla completa */}
      <ReaderShortcutGhost
        isFullscreen={isFullscreen}
        entries={readerGhostEntries}
      />

      {/* Cierre de libro: pantalla persistente, no un toast que se va */}
      <Dialog open={finishSheet !== null} onOpenChange={(o) => !o && setFinishSheet(null)}>
        <DialogContent className="sm:max-w-md" data-testid="finish-sheet">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {finishSheet?.kind === "pending"
                ? t("fb.pendingTitle")
                : t(finishSheet?.kind === "upgraded" ? "fb.upgradedTitle" : "fb.earnedTitle", {
                    tier: t(`badge.${(BADGE_TIERS[finishSheet?.tier ?? 1] ?? BADGE_TIERS[1]).key}`),
                  })}
            </DialogTitle>
            <DialogDescription>
              {finishSheet?.kind === "pending"
                ? `${t("fb.pendingBody")}${pendingMissingSuffix}`
                : t(finishSheet?.kind === "upgraded" ? "fb.upgradedBody" : "fb.earnedBody", {
                    title: book.title,
                    n: finishSheet?.readings ?? 1,
                  })}
            </DialogDescription>
          </DialogHeader>
          {pendingKind && (
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <label htmlFor="finish-pending-title" className="text-sm font-medium">
                  {t("lib.title")}
                </label>
                <input
                  id="finish-pending-title"
                  value={pendingTitle}
                  onChange={(e) => setPendingTitle(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="finish-pending-author" className="text-sm font-medium">
                  {t("lib.authorOptional")}
                </label>
                <input
                  id="finish-pending-author"
                  value={pendingAuthor}
                  onChange={(e) => setPendingAuthor(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              {pendingError && (
                <p role="alert" className="text-sm text-destructive">
                  {t("fb.failedBody")}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            {finishSheet?.kind === "pending" ? (
              <>
                <Button variant="ghost" onClick={() => setFinishSheet(null)} data-testid="finish-sheet-keep">
                  {t("fb.sheetContinue")}
                </Button>
                <Button
                  onClick={() => void savePendingMeta()}
                  disabled={!pendingTitle.trim() || pendingSaving}
                  data-testid="finish-sheet-save"
                >
                  {t("fb.sheetSaveFinish")}
                </Button>
              </>
            ) : (
              <Button onClick={() => setFinishSheet(null)} data-testid="finish-sheet-continue">
                {t("fb.sheetContinue")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Indicador sutil de guardado */}
      {busy && (
        <div data-chrome className="pointer-events-none fixed bottom-3 right-3 z-40 rounded-full border border-border/60 bg-card/90 px-3 py-1 text-xs text-muted-foreground shadow-lg">
          {t("rv.loadingPage")}
        </div>
      )}
    </div>
  );
}

"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/reader/ZoomControls";
import { ShortcutGhost, type ShortcutGhostEntry } from "@/components/reader/ShortcutGhost";
import {
  ChevronLeft,
  ChevronRight,
  Coffee,
  Gauge,
  Maximize,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Settings2,
  Target,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useSettings } from "@/lib/settings";
import { useI18n } from "@/lib/i18n";
import { teleprompterPageContaining, teleprompterWordRanges } from "@/core/teleprompter";
import { direccionArrastre, esTap, iniciarGesto, type GestoActivo } from "@/core/touch-gestures";
import { useFullscreen } from "@/hooks/use-fullscreen";
import { useWakeLock } from "@/hooks/use-wake-lock";
import {
  useTeleprompterWindow,
} from "@/hooks/use-teleprompter-window";
import { useTeleprompterPlayer } from "@/hooks/use-teleprompter-player";
import {
  clampTeleprompterDescanso,
  clampTeleprompterFontScale,
  clampTeleprompterImagenHold,
  clampTeleprompterWps,
  TELEPROMPTER_DESCANSO_S,
  TELEPROMPTER_FONT_MAX,
  TELEPROMPTER_FONT_MIN,
  TELEPROMPTER_FONT_STEP,
  fondoUrlDe,
} from "@/core/types";
import type { BookDTO } from "@/core/types";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { cn } from "@/lib/utils";
import type { StreamWindow } from "@/hooks/use-teleprompter-window";

interface TeleprompterOverlayProps {
  book: BookDTO;
  doc: PDFDocumentProxy | null;
  /** EPUB: bloques reales de la página (h1-h4 en el flujo) */
  getPageBlocks?: (page: number) => Promise<import("@/core/teleprompter").TeleprompterBlock[]>;
  pageNum: number;
  numPages: number;
  /**
   * Dominio de páginas que alimenta el flujo ("pdf" | "text" | "epub"): si
   * cambia con el overlay abierto, la ventana se reconstruye en la página
   * nueva aunque el número coincida (texto virtual y página real no son lo
   * mismo).
   */
  sourceKey: string;
  /** gira la página real del lector (mueve el riel; NO cuenta páginas) */
  onGoToPage: (page: number, opts?: { silent?: boolean }) => void;
  /** la página se terminó: el lector la marca como leída (idempotente) */
  onPageRead: (page: number) => void;
  /** páginas de hoy de ESTE libro (mismo conteo que la cabecera del lector) */
  todayPages: number;
  /** meta efectiva del libro (propia o global) para el par de hoy */
  todayGoal: number;
  onClose: () => void;
  /** hoja de ajustes controlada desde ReaderView (también se abre desde ConfigPanel) */
  tpSettingsOpen?: boolean;
  onTpSettingsOpenChange?: (open: boolean) => void;
  /** página escaneada: volver al lector lanzando el OCR de esta página */
  onOpenOcr?: () => void;
}

/** ms de quietud antes de que el teleprompter oculte su propia UI */
const TP_IDLE_MS = 3500;

/** la página pedida aún no está en la ventana: abriendo (derivado, sin efectos) */
function isStaleWindow(win: StreamWindow | null, pageNum: number): boolean {
  return !win || pageNum < win.start || pageNum > win.start + win.pages.length - 1;
}

/** avance DENTRO de la página que contiene el carácter activo, en % (0 sin
    página medible). Con la columna viva el progreso es por página real: los
    offsets dicen dónde empieza y acaba cada una dentro del flujo. Al filo del
    final (o página muda contenedora) se camina atrás a la última con texto. */
function pagePct(lit: number, offsets: number[]): number {
  if (offsets.length < 2) return 0;
  let k = teleprompterPageContaining(offsets, lit);
  while (k > 0 && (offsets[k + 1] ?? 0) - (offsets[k] ?? 0) <= 0) k -= 1;
  const from = offsets[k] ?? 0;
  const len = (offsets[k + 1] ?? 0) - from;
  if (len <= 0) return 0;
  return Math.min(100, Math.max(0, ((lit - from) / len) * 100));
}

/** etiqueta del botón de avance según el estado de la reproducción */
function nextLabelFor(atEnd: boolean, pageDone: boolean, t: (k: string) => string): string {
  if (atEnd) return t("tp.end");
  return pageDone ? t("tp.nextPage") : t("tp.next");
}

/**
 * Modo teleprompter continuo: la página se lee como una columna única que sube
 * sola mientras las letras se encienden, con el carácter activo a ~40 % del
 * alto. La ventana es una COLUMNA VIVA (teleprompter-cruce-sin-evento): la
 * página nueva se añade DEBAJO al cruzar —sin evento visual— y las ya leídas
 * permanecen encima hasta que el scroll las saca de vista; la poda frontal
 * (fuera de encuadre, con compensación de scroll) es imperceptible.
 *
 * Composición visual: la capa de datos/DOM vive en `use-teleprompter-window`
 * y el control de reproducción (motor, pausa, rebobinado, cruce, poda) en
 * `use-teleprompter-player`.
 */
/** memo: el cronómetro del lector re-renderiza cada segundo; el overlay solo
    debe repintarse si cambian sus props memoizadas (página, fuente, cierre). */
export const TeleprompterOverlay = memo(function TeleprompterOverlay({
  book,
  doc,
  getPageBlocks,
  pageNum,
  numPages,
  sourceKey,
  onGoToPage,
  onPageRead,
  todayPages,
  todayGoal,
  onClose,
  tpSettingsOpen: tpSettingsOpenProp,
  onTpSettingsOpenChange,
  onOpenOcr,
}: TeleprompterOverlayProps) {
  const tpSet = useSettings((s) => s.teleprompter);
  const setTeleprompter = useSettings((s) => s.setTeleprompter);
  const { t } = useI18n();
  // control DIRECTO de velocidad: sin presets (la dueña manda, 24-10)
  const wps = clampTeleprompterWps(tpSet.wps);
  const instante = tpSet.instante;
  const wpsActivo = instante ? null : wps;
  const auto = tpSet.auto;
  const fontScale = clampTeleprompterFontScale(tpSet.fontScale);
  const speedLabel = instante
    ? t("tp.instantLabel")
    : t("tp.wpsLabel", {
        wps: wps.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      });
  // fondo del escenario: portada del libro o imagen propia, siempre filtrada
  const fondoImg =
    tpSet.fondo === "portada"
      ? book.coverUrl ?? null
      : tpSet.fondo === "imagen"
        ? tpSet.fondoRuta ? fondoUrlDe(tpSet.fondoRuta) : null
        : null;
  const fondoFiltro = Math.round(tpSet.fondoFiltro);

  const changeFont = useCallback(
    (delta: number) => {
      setTeleprompter({
        fontScale: clampTeleprompterFontScale(fontScale + delta * TELEPROMPTER_FONT_STEP),
      });
    },
    [fontScale, setTeleprompter]
  );

  // En el APK `disponible` es false: el WebView ya ocupa toda la pantalla.
  const { isFullscreen, toggleFullscreen, disponible: fullscreenDisponible } = useFullscreen();
  const [uiHidden, setUiHidden] = useState(false);
  /** P4: ajustes del teleprompter (tecla A). Controlado desde ReaderView si
      viene por props; si no, estado local (compat). */
  const [settingsOpenLocal, setSettingsOpenLocal] = useState(false);
  const settingsOpen = tpSettingsOpenProp ?? settingsOpenLocal;
  const setSettingsOpen = useCallback(
    (v: boolean) => {
      if (onTpSettingsOpenChange) onTpSettingsOpenChange(v);
      else setSettingsOpenLocal(v);
    },
    [onTpSettingsOpenChange]
  );

  // Hint táctil una sola vez (sin teclado no hay cómo descubrir los gestos:
  // tap pausa, arrastrar arriba relee). Se descarta al primer tap o a los 8 s.
  const [touchHint, setTouchHint] = useState<boolean>(() => {
    try {
      return window.matchMedia("(pointer: coarse)").matches && !localStorage.getItem("tp-touch-hint");
    } catch {
      return false;
    }
  });
  const dismissTouchHint = useCallback(() => {
    setTouchHint(false);
    try {
      localStorage.setItem("tp-touch-hint", "1");
    } catch {
      /* noop */
    }
  }, []);
  useEffect(() => {
    if (!touchHint) return;
    const id = window.setTimeout(dismissTouchHint, 8000);
    return () => window.clearTimeout(id);
  }, [touchHint, dismissTouchHint]);

  // Aviso de página leída: cuando el contador de hoy sube, una píldora efímera
  // lo confirma. No captura el puntero, no mueve el texto y no pausa el flujo.
  const [prevToday, setPrevToday] = useState(todayPages);
  const [noticeSeq, setNoticeSeq] = useState(0);
  const [noticeVisible, setNoticeVisible] = useState(false);
  if (todayPages > prevToday) {
    setPrevToday(todayPages);
    setNoticeSeq((n) => n + 1);
  }
  useEffect(() => {
    if (noticeSeq === 0) return;
    setNoticeVisible(true);
    const id = window.setTimeout(() => setNoticeVisible(false), 2600);
    return () => window.clearTimeout(id);
  }, [noticeSeq]);

  // Pantalla despierta: el teleprompter es el caso de uso de la lectura larga;
  // el overlay existe solo mientras el modo está abierto (con o sin F11).
  useWakeLock(true);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const settingsOpenRef = useRef(false);
  // ---------- tacto (APK): tap = pausa/reanuda, arrastrar atrás = pausa -----
  // Decisiones puras en lib/touch-gestures (testeado); aquí solo registro
  // puntos. El tap NUNCA avanza página (regla de la dueña) — es el equivalente
  // táctil de la barra espaciadora. La cámara cede ante el dedo (mismo
  // contrato que con la rueda: el desplazamiento manual manda).
  const gestoRef = useRef<GestoActivo | null>(null);
  const ultimoYRef = useRef(0);

  useEffect(() => {
    settingsOpenRef.current = settingsOpen;
  }, [settingsOpen]);

  // el navegador topa los AudioContext vivos: al cerrar el teleprompter se
  // suelta el suyo (si no, tras unas cuantas aperturas el tic se apaga solo)
  useEffect(() => {
    return () => {
      void audioCtxRef.current?.close();
      audioCtxRef.current = null;
    };
  }, []);

  // ---------- tic de tipeo (WebAudio, muy bajo) ----------
  const tpTick = useCallback(() => {
    if (!tpSet.sound) return;
    try {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AC();
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        void ctx.resume();
        return; // no sonar hasta que el contexto despierte
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = 1500 + Math.random() * 400;
      gain.gain.setValueAtTime(0.014, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.026);
    } catch {
      /* el sonido nunca debe romper la lectura */
    }
  }, [tpSet.sound]);

  const tpWin = useTeleprompterWindow({
    doc,
    getPageBlocks,
    numPages,
    wps: wpsActivo,
    porFrase: tpSet.tarjetasPorFrase,
    pausaImagen: tpSet.pausaImagen,
    imagenHoldMs: clampTeleprompterImagenHold(tpSet.imagenHoldMs),
  });
  const {
    win,
    setWin,
    winRef,
    winSourceRef,
    loadBlocks,
    scrollRef,
    stream,
    pageOffsets,
    pruneMeasure,
    totalChars,
    cancelViewAnim,
    stageViewAnchor,
  } = tpWin;

  // ---------- progreso y estado de inicio imperativos ----------
  // El motor publica cada encendido por callback, sin setState por letra:
  // React solo se re-renderiza en transiciones reales (pausa, fin de página,
  // botón prev habilitado/deshabilitado). El ancho de la barra se actualiza
  // con transform (compositor) y aria-valuenow cuando cambia el entero.
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const progressCtxRef = useRef<{ win: StreamWindow | null; pageOffsets: number[] }>({
    win: null,
    pageOffsets: [],
  });
  progressCtxRef.current = { win, pageOffsets };
  const lastPctRef = useRef(-1);
  const atStartRef = useRef(true);
  const [atStart, setAtStart] = useState(true);
  const publishLit = useCallback((lit: number) => {
    const ctx = progressCtxRef.current;
    const pct = pagePct(lit, ctx.pageOffsets);
    const rounded = Math.round(pct);
    if (rounded !== lastPctRef.current) {
      lastPctRef.current = rounded;
      if (progressFillRef.current) {
        progressFillRef.current.style.transform = `scaleX(${pct / 100})`;
      }
      progressBarRef.current?.setAttribute("aria-valuenow", String(rounded));
    }
    const nextAtStart = !ctx.win || (ctx.win.start <= 1 && lit <= 0);
    if (atStartRef.current !== nextAtStart) {
      atStartRef.current = nextAtStart;
      setAtStart(nextAtStart);
    }
  }, []);

  // El cruce de página virtual NO es un evento (teleprompter-cruce-sin-evento):
  // la página nueva se AÑADE debajo de la columna y el texto leído permanece
  // encima hasta que el scroll lo saca de vista; la poda frontal ocurre fuera
  // de encuadre, con compensación de scroll imperceptible. La única espera con
  // Auto es la del revelado instantáneo (pageDone), en el player: ahí no hay
  // ritmo de letras que proteger.

  const player = useTeleprompterPlayer({
    pageNum,
    win,
    setWin,
    winRef,
    winSourceRef,
    loadBlocks,
    numPages,
    sourceKey,
    hasSource: !!doc || !!getPageBlocks,
    onGoToPage,
    onPageRead,
    stream,
    pageOffsets,
    pruneMeasure,
    totalChars,
    spansRef: tpWin.spansRef,
    scrollRef,
    scrollToChar: tpWin.scrollToChar,
    stageViewAnchor,
    auto,
    plainHeadings: tpSet.headingStyle === "texto",
    wps: wps,
    tick: tpTick,
    sweep: tpSet.guideStyle === "barrido",
    onLit: publishLit,
  });

  const { playing, setPlaying, pageDone, bookDone, forward, rewindOne, stepForward, goToNextPage, goToPrevPage, loadError, retryLoad } = player;

  // Leaving the tab/window pauses the flow instead of reading on unattended.
  useEffect(() => {
    const pause = () => setPlaying(false);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") pause();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", pause);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", pause);
    };
  }, [setPlaying]);

  // ---------- aviso de descanso (change teleprompter-descanso-lectura) ----------
  // Lectura sostenida en pantalla se degrada: atención en piloto automático,
  // más regresiones, fatiga ocular. Tras `descansoMin` minutos de LECTURA
  // REAL (pausa no cuenta, pestaña oculta tampoco) el aviso se arma y aparece
  // en el PRÓXIMO corte natural —pausa de la lectora o cruce de página—,
  // nunca a mitad de frase. No pausa sola: sugiere. Aceptar detiene el flujo
  // y abre 20 s de descanso (regla 20-20-20); al terminar, la reanudación es
  // explícita (la lectora puede estar mirando por la ventana).
  const descansoMin = clampTeleprompterDescanso(tpSet.descansoMin);
  const [descansoSeg, setDescansoSeg] = useState(0);
  const descansoSegRef = useRef(0);
  const [descansoVisible, setDescansoVisible] = useState(false);
  const [descansoActivo, setDescansoActivo] = useState(false);
  const [descansoRestante, setDescansoRestante] = useState(TELEPROMPTER_DESCANSO_S);
  const descansoActivoRef = useRef(false);
  useEffect(() => {
    descansoActivoRef.current = descansoActivo;
  }, [descansoActivo]);

  // contador de lectura real: corre solo en marcha y con la pestaña visible
  useEffect(() => {
    if (descansoMin <= 0 || !playing) return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      descansoSegRef.current += 1;
      setDescansoSeg(descansoSegRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [descansoMin, playing]);

  const descansoArmado = descansoMin > 0 && descansoSeg >= descansoMin * 60;

  // Cortes naturales: pausa de la lectora o cruce de página. Se detectan
  // AJUSTANDO ESTADO DURANTE EL RENDER (patrón de la casa —ver el aviso de
  // llegada que fue—): comparar lo que ya sabemos en render evita efectos
  // que encadenen renders (react-hooks/set-state-in-effect). La apertura no
  // cuenta como cruce y el descanso ya activo no reabre nada.
  const [descansoPausaVisto, setDescansoPausaVisto] = useState(false);
  const [descansoPaginaVista, setDescansoPaginaVista] = useState<number | null>(pageNum);
  if (descansoArmado && !playing && !descansoPausaVisto) {
    // corte natural 1: la lectora ya se pausó (rueda arriba, rebobinado, botón)
    setDescansoPausaVisto(true);
    if (!descansoActivo) setDescansoVisible(true);
  } else if ((!descansoArmado || playing) && descansoPausaVisto) {
    setDescansoPausaVisto(false);
  }
  if (pageNum !== descansoPaginaVista) {
    // corte natural 2: cruce de página con el aviso armado (prev == null: apertura)
    setDescansoPaginaVista(pageNum);
    if (descansoPaginaVista != null && descansoArmado && !descansoActivo) {
      setDescansoVisible(true);
    }
  }

  /** cierra aviso y velo, y pone el contador a cero (se rearma al cumplir de nuevo) */
  const descansoCerrar = useCallback(() => {
    setDescansoVisible(false);
    setDescansoActivo(false);
    setDescansoRestante(TELEPROMPTER_DESCANSO_S);
    descansoSegRef.current = 0;
    setDescansoSeg(0);
  }, []);

  /** aceptar el descanso: el flujo se detiene y entra el velo con la cuenta */
  const descansarAhora = useCallback(() => {
    setPlaying(false);
    setDescansoVisible(false);
    setDescansoRestante(TELEPROMPTER_DESCANSO_S);
    setDescansoActivo(true);
  }, [setPlaying]);

  /** terminar el descanso (cuenta completa, «terminar antes» o Esc): reanuda */
  const descansoTerminar = useCallback(() => {
    descansoCerrar();
    setPlaying(true);
  }, [descansoCerrar, setPlaying]);

  // cuenta atrás del descanso activo (timeout encadenado: un tic por segundo)
  useEffect(() => {
    if (!descansoActivo || descansoRestante <= 0) return;
    const id = window.setTimeout(() => setDescansoRestante((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [descansoActivo, descansoRestante]);

  // ---------- el overlay toma el foco (bloquea los atajos del lector) ----------
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    let hideTimer = 0;
    const arm = () => {
      if (hideTimer) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        // con la sheet de ajustes abierta la UI no se esconde (sería niebla
        // para quien está tocando controles)
        if (!settingsOpenRef.current) setUiHidden(true);
        else arm();
      }, TP_IDLE_MS);
    };
    const wake = (e: Event) => {
      // The immersed close chip must receive its first click: waking on its
      // pointerdown unmounts it before the click lands (critique #15).
      if ((e.target as Element | null)?.closest?.('[data-testid="tp-close-immersed"]')) return;
      setUiHidden(false);
      arm();
    };
    const events: (keyof WindowEventMap)[] = ["pointermove", "pointerdown", "keydown", "wheel", "focus"];
    // CAPTURA: el manejador de teclas del overlay hace stopPropagation de las
    // teclas que consume; el despertar de la UI debe correr antes.
    events.forEach((ev) => window.addEventListener(ev, wake, { passive: true, capture: true }));
    arm();
    return () => {
      if (hideTimer) window.clearTimeout(hideTimer);
      events.forEach((ev) => window.removeEventListener(ev, wake, { capture: true }));
    };
  }, []);

  // ---------- teclado ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      // Un input/textarea (hoja de fin, por ejemplo) o cualquier diálogo de
      // Radix abierto encima del overlay manda: no le robamos sus teclas.
      if (
        target &&
        (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      ) {
        return;
      }
      if (document.querySelector('[data-slot="dialog-content"], [data-slot="sheet-content"]')) return;
      if (e.key === "Tab") {
        const root = rootRef.current;
        if (!root) return;
        const focusables = Array.from(
          root.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => {
          const style = window.getComputedStyle(el);
          return style.display !== "none" && style.visibility !== "hidden" && el.getClientRects().length > 0;
        });
        if (focusables.length === 0) {
          e.preventDefault();
          root.focus();
          return;
        }
        const active = document.activeElement as HTMLElement | null;
        const index = active ? focusables.indexOf(active) : -1;
        if (e.shiftKey) {
          if (index <= 0) {
            e.preventDefault();
            focusables[focusables.length - 1].focus();
          }
        } else if (index === -1 || index === focusables.length - 1) {
          e.preventDefault();
          focusables[0].focus();
        }
        return;
      }
      // descanso activo: el teclado es del descanso — Esc lo termina antes
      // (y reanuda); el resto de teclas no toca nada bajo el velo
      if (descansoActivoRef.current) {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          descansoTerminar();
        }
        return;
      }
      // Jerarquía de Escape (change teleprompter-ajustes-inmode): con la sheet
      // de ajustes abierta, Esc LA CIERRA (Radix) y las demás teclas son suyas
      // — el overlay no debe salir del modo por debajo de la sheet.
      if (settingsOpenRef.current) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        // → avanza una letra; Shift+→ cambia de página
        if (e.shiftKey) goToNextPage();
        else stepForward();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        // ← retrocede una letra; Shift+← vuelve a la página anterior
        if (e.shiftKey) goToPrevPage();
        else rewindOne();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setPlaying(false);
        cancelViewAnim(); // el desplazamiento manual manda: el seguimiento se re-ancla al reanudar
        const root = scrollRef.current;
        if (root) root.scrollTop -= Math.max(80, root.clientHeight * 0.15);
      } else if (e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        if (pageDone || bookDone) forward();
        else setPlaying((v) => !v);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        e.stopPropagation();
        changeFont(-1);
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        e.stopPropagation();
        changeFont(1);
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        e.stopPropagation();
        toggleFullscreen();
      } else if (e.key === "a" || e.key === "A") {
        e.preventDefault();
        e.stopPropagation();
        setSettingsOpen(true);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [forward, rewindOne, stepForward, goToNextPage, goToPrevPage, onClose, pageDone, bookDone, changeFont, toggleFullscreen, setPlaying, scrollRef, cancelViewAnim, descansoTerminar]);

  const stale = isStaleWindow(win, pageNum);
  const atEnd = bookDone;
  const nextLabel = nextLabelFor(atEnd, pageDone, t);

  const tpGhostEntries = useMemo<ShortcutGhostEntry[]>(
    () => [
      { keys: "→", action: t("ghost.tp.next") },
      { keys: "←", action: t("ghost.tp.rewind") },
      { keys: "Shift+→ / ←", action: t("ghost.tp.page") },
      { keys: "↑", action: t("ghost.tp.up") },
      { keys: t("config.keySpace"), action: t("ghost.tp.pause") },
      { keys: "−/+", action: t("ghost.tp.font") },
      { keys: "A", action: t("ghost.tp.settings") },
      ...(fullscreenDisponible ? [{ keys: "M", action: t("ghost.tp.fullscreen") }] : []),
      { keys: "Esc", action: t("ghost.tp.exit") },
    ],
    [t, fullscreenDisponible]
  );

  /** La columna viva se renderiza POR PÁGINAS: cada página es un wrapper
      (data-page) que el flujo añade debajo al cruzar y poda por delante
      cuando su pie sale del encuadre. Las claves son el número de página
      real — estables al añadir y al podar: los bloques NO se re-montan. */
  const pagesJsx = useMemo(() => {
    if (!win) return null;
    return win.pages.map((blocks, k) => {
      const pageNo = win.start + k;
      return (
        <div key={pageNo} className="tp-page" data-page={pageNo}>
          {(blocks ?? []).map((b, bi) => {
            // tarjeta de imagen (P2): UN span revelable que contiene la figura;
            // el encendido (.on) la desvela como el resto de letras
            if (b.image) {
              return (
                <p key={`${pageNo}-${bi}`} className="tp-block tp-img-block" data-block={bi}>
                  <span className="tp-ch tp-img">
                    <img src={b.image} alt="" draggable={false} decoding="async" />
                  </span>
                </p>
              );
            }
            // h1-h4 son títulos (mismo criterio que buildTeleprompterStream):
            // se presentan con su etiqueta y estilo de título
            const esTitulo = b.kind === "h1" || b.kind === "h2" || b.kind === "h3" || b.kind === "h4";
            const Tag = (esTitulo ? b.kind : "p") as "h1" | "h2" | "h3" | "h4" | "p";
            const chars = Array.from(b.text);
            return (
              <Tag
                key={`${pageNo}-${bi}`}
                className={cn("tp-block", esTitulo && "tp-block-h font-display")}
                data-block={bi}
              >
                {teleprompterWordRanges(b.text).map((w, wi) => (
                  <span key={wi} className="tp-w">
                    {chars.slice(w.start, w.end).map((ch, j) => (
                      <span key={w.start + j} className="tp-ch">
                        {ch}
                      </span>
                    ))}
                  </span>
                ))}
              </Tag>
            );
          })}
        </div>
      );
    });
  }, [win]);

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={cn("tp-overlay fixed inset-0 z-[70] outline-none", uiHidden && "tp-immersed")}
      role="dialog"
      aria-modal="true"
      aria-label={t("tp.aria")}
      data-testid="tp-overlay"
      data-heading-style={tpSet.headingStyle}
      data-guide={tpSet.guideStyle}
      style={{ "--tp-font-scale": fontScale } as React.CSSProperties}
    >
      {/* Fondo del escenario: portada del libro o imagen propia, SIEMPRE con
          filtro en runtime (oscurecer + desaturar + contraste) para que las
          letras se lean. «tema» no pinta nada: el color de la casa manda.
          La imagen NUNCA se modifica: el filtro es de la app. */}
      {fondoImg && (
        <div className="pointer-events-none absolute inset-0 z-0" aria-hidden data-testid="tp-background">
          <img
            src={fondoImg}
            alt=""
            className="h-full w-full object-cover"
            style={{
              filter: `saturate(${100 - 0.8 * fondoFiltro}%) contrast(${100 + 0.25 * fondoFiltro}%) brightness(${100 - 0.45 * fondoFiltro}%)`,
            }}
          />
          <div
            className="absolute inset-0"
            style={{ background: `rgb(4 8 20 / ${Math.min(88, 22 + 0.62 * fondoFiltro)}%)` }}
          />
        </div>
      )}

      {/* Recordatorio de teclas del teleprompter: aparece una vez al volver a
          la pestaña (ya no vigila el mouse, ver ShortcutGhost) */}
      <ShortcutGhost entries={tpGhostEntries} testId="tp-shortcut-ghost" />

      {/* Aviso de descanso (teleprompter-descanso-lectura): píldora con
          acciones en un corte natural — nunca a mitad de frase; no pausa
          sola, sugiere. Con acciones SÍ captura el puntero (.tp-rest-card). */}
      {descansoVisible && !descansoActivo && descansoMin > 0 && (
        <div
          className="tp-notice tp-rest-card"
          role="status"
          aria-live="polite"
          data-testid="tp-rest-notice"
        >
          <Coffee className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {t("tp.rest.suggest", { minutes: descansoMin })} · {t("tp.rest.ask")}
          </span>
          <Button size="sm" className="tap-44 h-11 px-3 text-xs sm:h-7" onClick={descansarAhora} data-testid="tp-rest-take">
            {t("tp.rest.take")}
          </Button>
          <Button variant="ghost" size="sm" className="tap-44 h-11 px-3 text-xs sm:h-7" onClick={descansoCerrar} data-testid="tp-rest-skip">
            {t("tp.rest.skip")}
          </Button>
        </div>
      )}

      {/* Aviso de página leída: mismo sitio y forma que el de descanso, pero
          nunca se solapan. La clave reinicia la animación en cada página. */}
      {noticeVisible && !descansoVisible && (
        <div
          key={noticeSeq}
          className="tp-notice tp-notice-flash"
          role="status"
          aria-live="polite"
          data-testid="tp-page-notice"
        >
          <span>{t("tp.pageRead", { today: todayPages, goal: todayGoal })}</span>
        </div>
      )}

      {/* Barra superior: identidad + progreso + controles (auto-ocultable).
          Con fondo (peticion de la duena): la banda .tp-header da armonia con
          la lectura y el texto no compite con el libro. */}
      <div className="tp-chrome tp-header absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-5 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm font-semibold text-foreground/90">{book.title}</p>
          {/* Móvil: estado corto en UNA línea (el completo envolvía a 3);
              desktop: el completo con velocidad */}
          <p className="truncate whitespace-nowrap text-xs text-muted-foreground sm:hidden" data-testid="tp-status-short">
            {t("tp.statusShortToday", { page: pageNum, total: numPages, today: todayPages, goal: todayGoal })}
          </p>
          <p className="hidden truncate whitespace-nowrap text-xs text-muted-foreground sm:block">
            {t("tp.status", {
              page: pageNum,
              total: numPages,
              speed: speedLabel,
            })}
          </p>
        </div>
        {/* Hoy de ESTE libro: mismo conteo que la cabecera del lector, vivo.
            En móvil se esconde (el dato vive en el lector y la barra no cabe). */}
        <span
          className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:flex"
          title={t("reader.goalBookTitle")}
          data-testid="tp-today"
        >
          <Target className="h-3.5 w-3.5" />
          {todayPages}/{todayGoal}
        </span>
        {/* Tamaño de letra vive en la sheet de ajustes (tecla A / botón): en
            móvil el par A−/A+ sobra y despeja la barra para el tacto. */}
        <Tip label={t("tp.fontTip", { pct: Math.round(fontScale * 100) })}>
          <div className="hidden items-center sm:flex" data-testid="tp-font-group">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 font-display"
              onClick={() => changeFont(-1)}
              disabled={fontScale <= TELEPROMPTER_FONT_MIN}
              aria-label={t("tp.fontMinusAria")}
              data-testid="tp-font-minus"
            >
              <span aria-hidden>A−</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 font-display"
              onClick={() => changeFont(1)}
              disabled={fontScale >= TELEPROMPTER_FONT_MAX}
              aria-label={t("tp.fontPlusAria")}
              data-testid="tp-font-plus"
            >
              <span aria-hidden>A+</span>
            </Button>
          </div>
        </Tip>
        <Tip label={tpSet.sound ? t("tp.muteTip") : t("tp.unmuteTip")}>
          <Button
            variant="ghost"
            size="icon"
            className="tap-44 h-8 w-8"
            onClick={() => setTeleprompter({ sound: !tpSet.sound })}
            aria-label={tpSet.sound ? t("tp.muteAria") : t("tp.unmuteAria")}
            data-testid="tp-sound"
          >
            {tpSet.sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </Button>
        </Tip>
        {fullscreenDisponible && (
        <Tip label={isFullscreen ? t("tp.exitFullscreen") : t("tp.fullscreen")}>
          <Button
            variant="outline"
            size="icon"
            className="tap-44 h-8 w-8 shrink-0"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? t("tp.exitFullscreen") : t("tp.fullscreen")}
            data-testid="tp-fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </Button>
        </Tip>
        )}
        {/* Auto también vive en la sheet: en móvil fuera de la barra */}
        <Tip label={auto ? t("tp.autoOnTip") : t("tp.autoOffTip")}>
          <Button
            variant={auto ? "secondary" : "ghost"}
            size="sm"
            className={cn("hidden h-8 gap-1.5 text-xs sm:inline-flex", auto && "text-primary")}
            onClick={() => setTeleprompter({ auto: !tpSet.auto })}
            aria-pressed={auto}
            aria-label={auto ? t("tp.autoOnAria") : t("tp.autoOffAria")}
            data-testid="tp-auto"
          >
            <Repeat className="h-4 w-4" /> {t("tp.auto")}
          </Button>
        </Tip>
        <Button
          variant="ghost"
          size="sm"
          className="tap-44 h-8 gap-1.5 text-xs"
          onClick={() => setSettingsOpen(true)}
          aria-label={t("tp.speedAria")}
          aria-haspopup="dialog"
          data-testid="tp-speed"
        >
          <Gauge className="h-4 w-4" /> {speedLabel}
        </Button>
        <Tip label={t("tp.settingsTip")}>
          <Button
            variant="ghost"
            size="icon"
            className="tap-44 h-8 w-8"
            onClick={() => setSettingsOpen(true)}
            aria-label={t("tp.settingsAria")}
            aria-haspopup="dialog"
            data-testid="tp-settings"
          >
            <Settings2 className="h-4 w-4" />
          </Button>
        </Tip>
        <Tip label={t("tp.exitTip")}>
          <Button
            variant="ghost"
            size="icon"
            className="tap-44 h-8 w-8"
            onClick={onClose}
            aria-label={t("tp.exitAria")}
            data-testid="tp-close"
          >
            <X className="h-4 w-4" />
          </Button>
        </Tip>
      </div>

      {/* Descanso activo: velo con cuenta atrás (regla 20-20-20). La
          reanudación es explícita: la lectora puede estar lejos del teclado. */}
      {descansoActivo && (
        <div
          className="tp-rest-veil"
          role="dialog"
          aria-modal="true"
          aria-label={t("tp.rest.aria")}
          data-testid="tp-rest-overlay"
        >
          <div className="flex max-w-sm flex-col items-center gap-4 px-6 text-center">
            <Coffee className="h-6 w-6 text-primary" aria-hidden="true" />
            {descansoRestante > 0 ? (
              <>
                <p
                  className="font-display text-6xl font-semibold tabular-nums"
                  data-testid="tp-rest-count"
                >
                  {descansoRestante}
                </p>
                <p className="text-sm text-foreground/90">{t("tp.rest.tip")}</p>
              </>
            ) : (
              <p className="font-display text-lg font-semibold" data-testid="tp-rest-done">
                {t("tp.rest.done")}
              </p>
            )}
            <Button size="sm" onClick={descansoTerminar} data-testid="tp-rest-continue">
              {t("tp.rest.continue")}
            </Button>
          </div>
        </div>
      )}

      {/* P4: la hoja de ajustes vive en ReaderView (también se abre desde ConfigPanel);
          la jerarquía de Escape la gobierna settingsOpenRef arriba. */}

      {/* Progreso de la página (auto-ocultable) */}
      <div className="tp-chrome tp-progress absolute inset-x-0 z-20 px-5">
        <div
          ref={progressBarRef}
          className="h-1 w-full overflow-hidden rounded-full bg-foreground/10"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={0}
          data-testid="tp-progress"
        >
          <div ref={progressFillRef} className="tp-progress-fill h-full rounded-full" />
        </div>
      </div>

      {/* Guía «foco»: marcas en la banda del 40 % (donde la cámara deposita
          lo activo); el texto fluye hacia ellas y no hay barrido que perseguir */}
      {tpSet.guideStyle === "foco" && (
        <>
          <span className="tp-focus-marker tp-focus-left" aria-hidden>›</span>
          <span className="tp-focus-marker tp-focus-right" aria-hidden>‹</span>
        </>
      )}

      {/* Escenario: columna única con scroll real */}
      {/* El escenario NO avanza al hacer click (la dueña: «que no salte a la
          siguiente página»): avanzar es cosa del botón, la barra espaciadora
          o las flechas. En táctil: un TAP pausa/reanuda y arrastrar hacia
          atrás (releer) pausa — la simetría de la rueda hacia arriba. */}
      <div
        className="tp-stage absolute inset-0 z-10"
        data-testid="tp-stage"
        onPointerDown={(e) => {
          gestoRef.current = iniciarGesto(e.clientX, e.clientY, e.timeStamp);
        }}
        onPointerUp={(e) => {
          const g = gestoRef.current;
          gestoRef.current = null;
          if (!g) return;
          if (esTap(g, e.clientX, e.clientY, e.timeStamp)) {
            dismissTouchHint();
            // mismo contrato que la barra espaciadora: en el corte de página
            // (pageDone) el tap CRUZA como el botón; fuera de él, pausa/reanuda
            if (pageDone || bookDone) forward();
            else setPlaying((v) => !v);
          }
        }}
        onPointerCancel={() => {
          gestoRef.current = null;
        }}
        onTouchStart={(e) => {
          const t0 = e.touches[0];
          if (!t0) return;
          ultimoYRef.current = t0.clientY;
          // el dedo agarra la columna: la cámara en vuelo se detiene (cede)
          cancelViewAnim();
        }}
        onTouchMove={(e) => {
          const t = e.touches[0];
          if (!t) return;
          const dy = t.clientY - ultimoYRef.current;
          ultimoYRef.current = t.clientY;
          // releer hacia atrás pausa el flujo (mismo contrato que la rueda
          // arriba en PC); arrastrar adelante deja seguir
          if (direccionArrastre(dy) === "atras") setPlaying(false);
        }}
        onTouchCancel={() => {
          gestoRef.current = null;
        }}
      >
        {loadError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="text-sm text-muted-foreground">{t("tp.loadError")}</p>
            <Button variant="outline" size="sm" onClick={retryLoad}>
              {t("stage.tryAgain")}
            </Button>
          </div>
        ) : stale ? (
          <p className="flex h-full items-center justify-center text-sm text-muted-foreground">
            {t("tp.opening")}
          </p>
        ) : !win || totalChars === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="max-w-md" data-testid="tp-empty">
              {/* EPUB/texto nunca es «escaneado»: el consejo OCR solo vale para PDF-imagen */}
              <p className="font-display text-lg font-semibold">
                {getPageBlocks ? t("tp.emptyEpubTitle") : t("tp.emptyTitle")}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {getPageBlocks ? t("tp.emptyEpubBody") : t("tp.emptyBody")}
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                {getPageBlocks && pageNum < numPages && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onGoToPage(pageNum + 1)}
                    data-testid="tp-empty-next"
                  >
                    {t("tp.nextPage")}
                  </Button>
                )}
                {!getPageBlocks && (
                  <Button size="sm" onClick={() => (onOpenOcr ?? onClose)()} data-testid="tp-empty-ocr">
                    {t("tp.openOcr")}
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={onClose}>
                  {t("tp.backToReader")}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div
            ref={scrollRef}
            className="tp-scroll h-full overflow-y-auto px-6 pb-28"
            data-testid="tp-scroll"
            onWheel={(e) => {
              // releer hacia arriba pausa el avance; no apaga el texto.
              // Cualquier giro manual cancela la transición de vista: el objetivo
              // se recalcula contra el DOM real al reanudar el seguimiento.
              // Si había una transición en vuelo, se fija el scrollTop actual: así
              // se detiene también un scroll suave del compositor que la cámara
              // hubiera dejado en marcha (solo la primera vez, no en cada giro).
              // asignación a sí misma a propósito: corta un scroll suave del
              // compositor que la cámara hubiera dejado en marcha
              // eslint-disable-next-line no-self-assign
              if (cancelViewAnim()) e.currentTarget.scrollTop = e.currentTarget.scrollTop;
              if (e.deltaY < 0) setPlaying(false);
            }}
          >
            <div
              className="tp-stream mx-auto w-full max-w-[780px]"
              data-testid="tp-stream"
              data-page-start={win.start}
              data-pages={win.pages.length}
            >
              {pagesJsx}
            </div>
          </div>
        )}
      </div>

      {/* Controles inferiores (auto-ocultables). Con la misma banda que la
          cabecera (peticion de la duena: armonia arriba y abajo). En el centro,
          pausa/reanudar GRANDE: en el APK es el gesto del día a día y el botón
          pequeño de la cabecera se quedaba corto para el pulgar (44 px+). */}
      {touchHint && win && (
        <div className="pointer-events-none absolute inset-x-0 bottom-24 z-30 flex justify-center px-5" data-testid="tp-touch-hint">
          <span className="rounded-full border border-primary/40 bg-card/95 px-4 py-1.5 text-xs font-medium shadow-lg">
            {t("tp.touchHint")}
          </span>
        </div>
      )}
      <div className="tp-chrome tp-footer absolute inset-x-0 bottom-0 z-20 flex items-center justify-center gap-2 px-5 pb-4">
        <Button
          variant="outline"
          size="icon"
          className="h-11 w-11 sm:h-9 sm:w-9"
          onClick={rewindOne}
          disabled={!win || atStart}
          aria-label={t("tp.rewind")}
          data-testid="tp-prev"
        >
          <ChevronLeft className="h-5 w-5 sm:h-4 sm:w-4" />
        </Button>
        <Button
          size="icon"
          className="h-14 w-14 shadow-[var(--brutal-shadow)] sm:h-11 sm:w-11"
          onClick={() => {
            // barra espaciadora táctil: en corte de página o final, AVANZA
            if (pageDone || bookDone) forward();
            else setPlaying((v) => !v);
          }}
          disabled={atEnd}
          aria-label={playing && !pageDone && !bookDone ? t("tp.pauseAria") : t("tp.nextPageAria")}
          data-testid="tp-play-footer"
        >
          {playing ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
        </Button>
        {/* Simetría móvil: prev y next ambos cuadrados de 44px con solo icono
            (el label del next cargaba el cluster hacia la derecha); sm: label */}
        <Button
          variant="outline"
          size="sm"
          className="tap-44 h-11 w-11 justify-center px-0 text-xs sm:h-9 sm:w-auto sm:gap-1.5 sm:px-3"
          onClick={forward}
          disabled={atEnd}
          aria-label={atEnd ? t("tp.end") : pageDone ? t("tp.nextPageAria") : t("tp.nextAria")}
          data-testid="tp-next"
        >
          <span className="hidden sm:inline">{nextLabel}</span>
          <ChevronRight className="h-5 w-5 sm:h-4 sm:w-4" />
        </Button>
        <span className="ml-2 hidden text-xs text-muted-foreground sm:inline">{t("tp.hint")}</span>
      </div>

      {/* Salida siempre visible: con el chrome inmerso, salir no depende de
          adivinar un gesto ni de la tecla Escape */}
      {uiHidden && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40 h-10 w-10 border border-border/60 bg-card/70 backdrop-blur"
          onClick={onClose}
          aria-label={t("tp.exitAria")}
          data-testid="tp-close-immersed"
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
});

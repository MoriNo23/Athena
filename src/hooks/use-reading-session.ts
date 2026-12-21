"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { computeStreakState, groupSessionsByDay, dayKey, shouldMarkPage } from "@/core/reading";

type Pending = { pages: number; seconds: number };

/** Espera inicial y techo del reintento tras un fallo de guardado. */
const RETRY_BASE_MS = 1_000;
const RETRY_MAX_MS = 30_000;

/**
 * Instantánea de lo pendiente SIN descartarlo. El PATCH solo se da por
 * guardado cuando el servidor confirma; hasta entonces páginas/minutos y la
 * página sin confirmar siguen vivos para el siguiente intento. currentPage
 * solo se marca como cambiado si difiere del último flush confirmado: así un
 * cliente inactivo (u otro tab abierto) nunca revierte el progreso guardado
 * por otro lado.
 */
function snapshotPending(pending: Pending, page: number, lastFlushedPage: number) {
  return {
    pagesRead: pending.pages,
    minutes: Math.floor(pending.seconds / 60),
    page,
    pageChanged: page !== lastFlushedPage,
  };
}

/**
 * Motor de sesión de lectura: cronómetro con volcado periódico, guardado con
 * debounce (y fire-and-forget al desmontar), stats de hoy (racha/páginas/
 * minutos) y pausas en cortes naturales (se arma al cumplir la sesión
 * objetivo; el diálogo abre al girar página con la sesión cumplida).
 */
export function useReadingSession(opts: {
  bookId: string;
  initialPage: number;
  /** página visible ahora mismo: el dwell corre sobre ella */
  currentPage: number;
  /** lectura manual: cuenta por dwell. El teleprompter marca al terminar la página */
  dwellEnabled: boolean;
  pauseEnabled: boolean;
  pauseMinutes: number;
}) {
  const { bookId, initialPage, currentPage, dwellEnabled, pauseEnabled, pauseMinutes } = opts;

  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [todayStats, setTodayStats] = useState({ streak: 0, pagesToday: 0, minutesToday: 0 });
  /** páginas de hoy de ESTE libro: base del servidor + contador vivo de la sesión */
  const [bookPagesToday, setBookPagesToday] = useState(0);

  // ---------- Guardado de progreso ----------
  const pending = useRef<Pending>({ pages: 0, seconds: 0 });
  const lastSavedPage = useRef(initialPage);
  // última página CONFIRMADA por el servidor: arranca en la inicial para no
  // mandar un PATCH de ceros al montar/desmontar.
  const lastFlushedPage = useRef(initialPage);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryDelayRef = useRef(RETRY_BASE_MS);
  // Los flush se encadenan: nunca hay dos PATCH en vuelo ni llegan fuera de orden.
  const flushChain = useRef<Promise<void>>(Promise.resolve());
  // Instantánea del PATCH en vuelo: al salir solo se envía lo que no cubre.
  const inFlight = useRef<{ pagesRead: number; minutes: number } | null>(null);
  const flushRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const mountedRef = useRef(true);
  const sessionSecRef = useRef(0);
  // «Hoy del libro»: base inmutable leída al montar + contador monótono de la
  // sesión. El contador propio NO es pending.pages: pending se vacía con cada
  // volcado al servidor y el par de la cabecera no puede menguar al guardar.
  const bookBaseRef = useRef(0);
  const bookLiveRef = useRef(0);
  // Página marcada como leída en ESTA sesión: un mismo número nunca suma dos
  // veces, aunque se rebobine y se vuelva a terminar.
  const markedRef = useRef(new Set<number>());
  const pageRef = useRef(currentPage);
  const dwellRef = useRef({ page: currentPage, ms: 0 });
  const dwellEnabledRef = useRef(dwellEnabled);

  useEffect(() => {
    pageRef.current = currentPage;
  }, [currentPage]);
  useEffect(() => {
    dwellEnabledRef.current = dwellEnabled;
  }, [dwellEnabled]);

  // ---------- Pausas en cortes naturales ----------
  const [pauseArmed, setPauseArmed] = useState(false);
  const [pauseDialogOpen, setPauseDialogOpen] = useState(false);
  const [pauseDraft, setPauseDraft] = useState("");
  const pauseArmedRef = useRef(pauseArmed);
  const pauseDialogRef = useRef(pauseDialogOpen);
  const pauseCfgRef = useRef({ enabled: pauseEnabled, minutes: pauseMinutes });

  useEffect(() => {
    pauseArmedRef.current = pauseArmed;
    pauseDialogRef.current = pauseDialogOpen;
  }, [pauseArmed, pauseDialogOpen]);
  useEffect(() => {
    pauseCfgRef.current = { enabled: pauseEnabled, minutes: pauseMinutes };
  }, [pauseEnabled, pauseMinutes]);

  const dismissPause = useCallback(() => {
    sessionSecRef.current = 0;
    setSessionSeconds(0);
    setPauseArmed(false);
    setPauseDialogOpen(false);
  }, []);

  /** Abre el diálogo de pausa precargando el recordatorio guardado */
  const openPauseDialog = useCallback((getRecap: () => string) => {
    setPauseDraft(getRecap());
    setPauseDialogOpen(true);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /** Reintento diferido con backoff: solo mientras el lector siga montado. */
  const scheduleRetry = useCallback(() => {
    if (!mountedRef.current || retryTimer.current) return;
    const delay = retryDelayRef.current;
    retryDelayRef.current = Math.min(delay * 2, RETRY_MAX_MS);
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      if (mountedRef.current) void flushRef.current();
    }, delay);
  }, []);

  /**
   * Un PATCH por vez, en cola. Toma la instantánea de lo pendiente, la envía
   * y solo la descarta si el servidor responde OK; si falla (HTTP o red) lo
   * pendiente queda intacto para el próximo flush/reintento, sin duplicar
   * conteos. currentPage solo viaja si cambió desde el último flush
   * confirmado: así un cliente inactivo (u otro tab abierto) nunca revierte
   * el progreso guardado por otro lado.
   */
  const runFlush = useCallback(async () => {
    if (!mountedRef.current) return;
    const { pagesRead, minutes, page, pageChanged } = snapshotPending(
      pending.current,
      lastSavedPage.current,
      lastFlushedPage.current
    );
    if (pagesRead === 0 && minutes === 0 && !pageChanged) return;

    inFlight.current = { pagesRead, minutes };
    try {
      const res = await fetch(`/api/books/${bookId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(pageChanged ? { currentPage: page } : {}),
          pagesRead,
          minutes,
        }),
        keepalive: true,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      console.warn("No se pudo guardar el progreso", e);
      inFlight.current = null;
      scheduleRetry();
      return;
    }
    inFlight.current = null;
    // Éxito: se descuenta exactamente lo enviado (lo acumulado mientras tanto
    // sigue pendiente para el próximo flush) y se confirma la página.
    pending.current.pages = Math.max(0, pending.current.pages - pagesRead);
    pending.current.seconds = Math.max(0, pending.current.seconds - minutes * 60);
    lastFlushedPage.current = page;
    retryDelayRef.current = RETRY_BASE_MS;
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
  }, [bookId, scheduleRetry]);

  const flushSave = useCallback(
    (pageOverride?: number) => {
      if (pageOverride !== undefined) lastSavedPage.current = pageOverride;
      const run = flushChain.current.then(() => runFlush());
      flushChain.current = run.catch(() => undefined);
      return run;
    },
    [runFlush]
  );

  useEffect(() => {
    flushRef.current = () => flushSave();
  }, [flushSave]);

  /** Cancela el guardado con debounce pendiente (p. ej. antes de un salto manual) */
  const cancelScheduledSave = useCallback(() => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
  }, []);

  /** Guardado con debounce tras girar página */
  const scheduleSave = useCallback(
    (page: number) => {
      // La posición más reciente se recuerda ya, no cuando dispare el
      // debounce: si el lector se desmonta antes, el flush de salida la conoce.
      lastSavedPage.current = page;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        saveTimer.current = null;
        void flushSave(page);
      }, 700);
    },
    [flushSave]
  );

  /**
   * ÚNICO punto que suma páginas: el dwell de lectura manual o el final de
   * página del teleprompter. Idempotente por página y sesión; guarda al instante
   * para que el contador de hoy no dependa del próximo volcado.
   */
  const markPageRead = useCallback(
    (page: number) => {
      if (markedRef.current.has(page)) return;
      markedRef.current.add(page);
      pending.current.pages += 1;
      bookLiveRef.current += 1;
      setBookPagesToday(bookBaseRef.current + bookLiveRef.current);
      void flushSave();
    },
    [flushSave]
  );

  /**
   * Guardado de salida con keepalive: no espera la cola ni el debounce. Si ya
   * hay un PATCH en vuelo se excluye su instantánea para no duplicar conteos
   * cuando confirme; solo viaja lo acumulado después.
   */
  const flushOnExit = useCallback(() => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    const snap = snapshotPending(
      pending.current,
      lastSavedPage.current,
      lastFlushedPage.current
    );
    const inAir = inFlight.current;
    const pagesRead = Math.max(0, snap.pagesRead - (inAir?.pagesRead ?? 0));
    const minutes = Math.max(0, snap.minutes - (inAir?.minutes ?? 0));
    if (pagesRead === 0 && minutes === 0 && !snap.pageChanged) return;
    fetch(`/api/books/${bookId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(snap.pageChanged ? { currentPage: snap.page } : {}),
        pagesRead,
        minutes,
      }),
      keepalive: true,
    }).catch(() => undefined);
  }, [bookId]);

  // Al ocultar/cerrar la pestaña se guarda ya (keepalive), sin esperar al
  // debounce ni al volcado periódico.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") void flushSave();
    };
    const onPageHide = () => {
      void flushSave();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [flushSave]);

  // Guardar al salir del lector
  useEffect(() => {
    return () => flushOnExit();
  }, [flushOnExit]);

  /** Registro de un giro de página: mueve la posición y arma el diálogo de pausa.
      Girar NO cuenta páginas — eso lo decide markPageRead. */
  const turn = useCallback((page: number, prev: number, silent: boolean, getRecap: () => string, noPause = false) => {
    // posición: el riel, la ETA y los hitos siguen el giro; el contador no.
    lastSavedPage.current = page;

    // pausa en corte natural: al girar la página con la sesión cumplida
    // (los saltos silenciosos no abren el diálogo; tampoco los giros que
    // cuentan desde el teleprompter: el diálogo quedaría tapado por la capa
    // inmersiva, sin poder verse, y la pausa sigue armada para el lector)
    if (!silent && !noPause && pauseArmedRef.current && page > prev && !pauseDialogRef.current) {
      setPauseDraft(getRecap());
      setPauseDialogOpen(true);
    }
  }, []);

  // Stats de hoy (racha, páginas, minutos) + base de hoy de ESTE libro, al montar
  useEffect(() => {
    fetch("/api/books", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        const books = data.books ?? [];
        const all = books.flatMap(
          (b: { sessions: { pagesRead: number; minutes: number; date: string }[] }) => b.sessions
        );
        const dayMap = groupSessionsByDay(all);
        const today = dayMap.get(dayKey(new Date())) ?? { pages: 0, minutes: 0 };
        setTodayStats({
          streak: computeStreakState(dayMap).streak,
          pagesToday: today.pages,
          minutesToday: today.minutes,
        });
        // base de hoy del libro abierto: sesiones de hoy de SU historial
        const mine = books.find((b: { id: string }) => b.id === bookId);
        const myToday = groupSessionsByDay(mine?.sessions ?? []).get(dayKey(new Date()));
        bookBaseRef.current = myToday?.pages ?? 0;
        setBookPagesToday(bookBaseRef.current + bookLiveRef.current);
      })
      .catch(() => undefined);
  }, [bookId]);

  // Cronómetro de sesión activa + volcado periódico de minutos + armado de pausa
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      pending.current.seconds += 1;
      const next = sessionSecRef.current + 1;
      sessionSecRef.current = next;
      setSessionSeconds(next);

      // dwell de lectura manual: el tiempo solo corre sobre la página actual
      // y con la pestaña visible (la comprobación de visibility es arriba).
      const page = pageRef.current;
      const dwell = dwellRef.current;
      if (dwell.page !== page) {
        dwell.page = page;
        dwell.ms = 0;
      }
      dwell.ms += 1000;
      if (
        dwellEnabledRef.current &&
        shouldMarkPage({ page, msOnPage: dwell.ms, marked: markedRef.current, visible: true })
      ) {
        markPageRead(page);
      }

      // pausa en cortes naturales: se arma al cumplir la sesión objetivo
      const cfg = pauseCfgRef.current;
      if (!cfg.enabled) {
        if (pauseArmedRef.current) setPauseArmed(false);
      } else if (next >= cfg.minutes * 60 && !pauseArmedRef.current) {
        setPauseArmed(true);
      }

      // Volcado parcial cada 5 min de minutos acumulados
      if (pending.current.seconds >= 300) {
        flushSave();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [flushSave, markPageRead]);

  return {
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
  };
}

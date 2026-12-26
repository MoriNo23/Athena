"use client";

import { BookDTO } from "@/core/types";

/** Agrupa sesiones por día (YYYY-MM-DD) sumando páginas y minutos */
export function groupSessionsByDay(
  sessions: { pagesRead: number; minutes: number; date: string }[]
): Map<string, { pages: number; minutes: number }> {
  const map = new Map<string, { pages: number; minutes: number }>();
  for (const s of sessions) {
    const d = new Date(s.date);
    const key = dayKey(d);
    const prev = map.get(key) ?? { pages: 0, minutes: 0 };
    map.set(key, {
      pages: prev.pages + s.pagesRead,
      minutes: prev.minutes + s.minutes,
    });
  }
  return map;
}

export function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Racha de días consecutivos leyendo (hoy o ayer como último día válido) */
export function computeStreak(dayMap: Map<string, { pages: number; minutes: number }>): number {
  let streak = 0;
  const today = new Date();
  // Si hoy no leyó pero ayer sí, la racha sigue viva (empieza por ayer)
  const cursor = new Date(today);
  if (!dayMap.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!dayMap.has(dayKey(cursor))) return 0;
  }
  while (dayMap.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Estado completo de la racha: días leídos, rescoldos y días salvados */
export interface StreakState {
  streak: number;
  /** rescoldos en mano (techo 2): cada uno salva un día perdido */
  rescoldos: number;
  /** días que no se leyó pero cubrió un rescoldo (siguen sumando a la racha) */
  frozenDays: Set<string>;
  /** días con lectura registrada */
  readDays: Set<string>;
}

/**
 * Racha con rescoldos, derivada del historial (sin contador guardado):
 * cada 7 días seguidos se gana un rescoldo (máx. 2 en mano); un día
 * perdido pasado gasta uno si hay y no rompe; sin rescoldo, reinicia.
 * Hoy sin leer todavía no gasta ni rompe: la racha sigue por ayer.
 */
export function computeStreakState(
  dayMap: Map<string, { pages: number; minutes: number }>,
  today: Date = new Date()
): StreakState {
  const readDays = new Set(dayMap.keys());
  const frozenDays = new Set<string>();
  if (readDays.size === 0) return { streak: 0, rescoldos: 0, frozenDays, readDays };

  const [y0, m0, d0] = [...readDays].sort()[0].split("-").map(Number);
  const cursor = new Date(y0, m0 - 1, d0);
  const todayKey = dayKey(today);
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  let streak = 0;
  let rescoldos = 0;
  while (cursor.getTime() <= end.getTime()) {
    const key = dayKey(cursor);
    if (readDays.has(key)) {
      streak++;
      if (streak % 7 === 0) rescoldos = Math.min(2, rescoldos + 1);
    } else if (key !== todayKey) {
      if (rescoldos > 0) {
        rescoldos--;
        frozenDays.add(key);
      } else {
        streak = 0;
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return { streak, rescoldos, frozenDays, readDays };
}

/** Hora de aviso válida: "HH:MM" en 24 h (el ajuste viaja tal cual entre capas) */
export function esHoraAvisoValida(v: unknown): v is string {
  return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

/**
 * Cuándo debe saltar el aviso de racha: hoy a la hora elegida si aún no
 * pasó; si ya pasó, mañana. Null = no avisar (sin hora, sin racha viva
 * o ya se leyó hoy).
 */
export function nextReminderAt(args: {
  time: string | null;
  streak: number;
  readToday: boolean;
  now: Date;
}): Date | null {
  if (!esHoraAvisoValida(args.time) || args.streak <= 0 || args.readToday) return null;
  const [h, m] = args.time.split(":").map(Number);
  const at = new Date(args.now.getFullYear(), args.now.getMonth(), args.now.getDate(), h, m, 0, 0);
  if (at.getTime() <= args.now.getTime()) at.setDate(at.getDate() + 1);
  return at;
}

/** Ritmo medio de páginas/día en los últimos 7 días */
export function computeDailyRate7d(dayMap: Map<string, { pages: number; minutes: number }>): number {
  let pages = 0;
  let _activeDays = 0;  // acumulador no leído en este bloque (7d usa pages/7)
  const today = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const entry = dayMap.get(dayKey(d));
    if (entry && entry.pages > 0) {
      pages += entry.pages;
      _activeDays++;
    }
  }
  return pages / 7; // promedio diario sobre 7 días naturales
}

/** Ritmo medio de páginas/día en los últimos 30 días */
export function computeDailyRate30d(dayMap: Map<string, { pages: number; minutes: number }>): number {
  let pages = 0;
  const today = new Date();
  for (let i = 0; i < 30; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const entry = dayMap.get(dayKey(d));
    if (entry && entry.pages > 0) pages += entry.pages;
  }
  return pages / 30;
}

/** Ritmo de toda la historia: páginas totales / días activos distintos */
export function computeAllTimeRate(dayMap: Map<string, { pages: number; minutes: number }>): number {
  let pages = 0;
  let activeDays = 0;
  for (const entry of dayMap.values()) {
    if (entry.pages > 0) {
      pages += entry.pages;
      activeDays++;
    }
  }
  return activeDays > 0 ? pages / activeDays : 0;
}

export type DailyRate = { pages: number; source: "7d" | "30d" | "total" } | null;

/**
 * Ritmo con reserva: primero los 7 días recientes, si no los 30 días, y como
 * último recurso el promedio de toda la historia. null = nunca se leyó nada.
 */
export function pickDailyRate(dayMap: Map<string, { pages: number; minutes: number }>): DailyRate {
  const r7 = computeDailyRate7d(dayMap);
  if (r7 > 0) return { pages: r7, source: "7d" };
  const r30 = computeDailyRate30d(dayMap);
  if (r30 > 0) return { pages: r30, source: "30d" };
  const all = computeAllTimeRate(dayMap);
  if (all > 0) return { pages: all, source: "total" };
  return null;
}

/** Fecha estimada de fin a ritmo actual */
export function estimateFinishDate(
  book: Pick<BookDTO, "totalPages" | "currentPage">,
  rate: number
): Date | null {
  if (rate <= 0) return null;
  // en la última página (o terminado): no queda nada que estimar
  if (book.currentPage >= book.totalPages) return null;
  // quedan por leer las páginas desde la actual (sin contar la que estás leyendo)
  const remaining = book.totalPages - (book.currentPage - 1);
  if (remaining <= 0) return null;
  const days = Math.ceil(remaining / rate);
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

export function formatDateEs(d: Date): string {
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "long" });
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

/**
 * Porcentaje de progreso con semántica de «páginas leídas»: en la pág. 1 el
 * libro está al 0 % (riel vacío tras un reinicio) y al llegar a la última
 * página se considera terminado (100 %).
 */
export function progressPct(book: BookDTO): number {
  if (book.totalPages <= 0) return 0;
  if (book.currentPage >= book.totalPages) return 100;
  return Math.max(0, Math.round(((book.currentPage - 1) / book.totalPages) * 100));
}

/**
 * Única definición de «libro terminado» para tarjeta y estadísticas: insignia
 * ganada o finishedAt. Llegar a la última página sin registrar deja el libro
 * en «badge pending», no terminado — las páginas solas no cuentan.
 */
export function isBookFinished(book: { badge?: unknown; finishedAt?: string | null }): boolean {
  return book.badge != null || book.finishedAt != null;
}

/** Tiempo mínimo con la página a la vista para darla por leída (ms). */
export const PAGE_READ_MIN_MS = 15_000;

/**
 * ¿Toca marcar la página como leída? Solo con la pestaña visible, pasado el
 * dwell mínimo y si la sesión aún no la marcó (idempotente por página).
 * La navegación NO entra aquí: moverse no es leer.
 */
export function shouldMarkPage(opts: {
  page: number;
  msOnPage: number;
  marked: ReadonlySet<number>;
  visible: boolean;
}): boolean {
  return opts.visible && opts.msOnPage >= PAGE_READ_MIN_MS && !opts.marked.has(opts.page);
}

/** Límites de página de cada tramo del riel (hitos) */
export function milestonePages(totalPages: number, segments: number): number[] {
  if (!Number.isFinite(segments) || segments <= 0 || !Number.isFinite(totalPages) || totalPages <= 0) {
    return [];
  }
  const total = Math.floor(totalPages);
  const out: number[] = [];
  const seen = new Set<number>();
  for (let i = 1; i <= segments; i++) {
    const page = Math.min(total, Math.max(1, Math.round((i * total) / segments)));
    if (seen.has(page)) continue;
    seen.add(page);
    out.push(page);
  }
  return out;
}

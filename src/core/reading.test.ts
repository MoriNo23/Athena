/**
 * Tests del riel (change primeros-tests-de-la-casa): matemática pura de hitos
 * y porcentaje de progreso. Correr con `bun test src/lib/reading.test.ts`.
 */
import { expect, test } from "bun:test";
import {
  computeStreakState,
  dayKey,
  estimateFinishDate,
  milestonePages,
  nextReminderAt,
  PAGE_READ_MIN_MS,
  progressPct,
  isBookFinished,
  shouldMarkPage,
} from "@/core/reading";
import type { BookDTO } from "@/core/types";

/** libro mínimo para progressPct: solo importan totalPages y currentPage */
function libro(totalPages: number, currentPage: number): BookDTO {
  return { totalPages, currentPage } as BookDTO;
}

test("milestonePages: reparte el total en tramos y el último es el total", () => {
  expect(milestonePages(280, 10)).toEqual([28, 56, 84, 112, 140, 168, 196, 224, 252, 280]);
  expect(milestonePages(100, 4)).toEqual([25, 50, 75, 100]);
});

test("milestonePages: redondeo round en tramos que no dividen exacto", () => {
  expect(milestonePages(7, 3)).toEqual([2, 5, 7]); // round(2.33)=2, round(4.67)=5
  expect(milestonePages(10, 3)).toEqual([3, 7, 10]);
});

test("milestonePages: segments raros no explotan", () => {
  expect(milestonePages(280, 0)).toEqual([]);
  expect(milestonePages(280, -3)).toEqual([]);
  expect(milestonePages(280, NaN)).toEqual([]);
  // no-entero: solo los enteros >= 1 cuentan
  expect(milestonePages(280, 2.9)).toEqual([97, 193]);
});

test("milestonePages: totalPages 0 o negativo no inventa tramos", () => {
  expect(milestonePages(0, 4)).toEqual([]);
  expect(milestonePages(-5, 2)).toEqual([]);
});

test("milestonePages: más tramos que páginas no duplica hitos", () => {
  expect(milestonePages(3, 10)).toEqual([1, 2, 3]);
  expect(milestonePages(1, 8)).toEqual([1]);
});

test("progressPct: página 1 es 0 % (riel vacío tras reinicio)", () => {
  expect(progressPct(libro(280, 1))).toBe(0);
});

test("progressPct: llegar a la última página es 100 %", () => {
  expect(progressPct(libro(280, 280))).toBe(100);
  expect(progressPct(libro(280, 281))).toBe(100); // pasarse no resta
});

test("progressPct: puntos intermedios", () => {
  expect(progressPct(libro(280, 2))).toBe(0); // round(1/280*100)=0
  expect(progressPct(libro(280, 71))).toBe(25);
  expect(progressPct(libro(280, 140))).toBe(50);
});

test("progressPct: totalPages inválido es 0 %", () => {
  expect(progressPct(libro(0, 5))).toBe(0);
  expect(progressPct(libro(-10, 1))).toBe(0);
});

test("isBookFinished: insignia o finishedAt; las páginas solas no cuentan", () => {
  // libro de 1 página en su última página, sin registrar: pendiente, no terminado
  expect(isBookFinished({ badge: null, finishedAt: null })).toBe(false);
  expect(isBookFinished({})).toBe(false);
  expect(isBookFinished({ badge: { tier: 1 }, finishedAt: null })).toBe(true);
  expect(isBookFinished({ badge: null, finishedAt: "2026-01-01T00:00:00.000Z" })).toBe(true);
});

test("estimateFinishDate: libro terminado o en la última página no estima", () => {
  expect(estimateFinishDate({ totalPages: 300, currentPage: 300 }, 2)).toBeNull();
  expect(estimateFinishDate({ totalPages: 300, currentPage: 299 }, 2)).not.toBeNull(); // 299 queda 2 páginas
  expect(estimateFinishDate({ totalPages: 300, currentPage: 150 }, 0)).toBeNull(); // ritmo 0 no estima
});

test("estimateFinishDate: días = ceil(restante / rate), mañana si cabe hoy", () => {
  const hoy = new Date();
  const d1 = estimateFinishDate({ totalPages: 300, currentPage: 100 }, 2); // quedan 201 → 101 días
  expect(d1).not.toBeNull();
  expect((d1!.getTime() - hoy.getTime()) / 86_400_000).toBeGreaterThan(99);
  const d2 = estimateFinishDate({ totalPages: 300, currentPage: 299 }, 2); // 1 página → 1 día
  expect((d2!.getTime() - hoy.getTime()) / 86_400_000).toBeGreaterThan(0);
});

test("shouldMarkPage: solo cuenta tras el dwell, con pestaña visible y una vez por página", () => {
  const marked = new Set<number>();
  const base = { page: 7, marked, visible: true };
  // recién entrado: no
  expect(shouldMarkPage({ ...base, msOnPage: 0 })).toBe(false);
  expect(shouldMarkPage({ ...base, msOnPage: PAGE_READ_MIN_MS - 1 })).toBe(false);
  // dwell cumplido: sí
  expect(shouldMarkPage({ ...base, msOnPage: PAGE_READ_MIN_MS })).toBe(true);
  // pestaña oculta: el tiempo no corre
  expect(shouldMarkPage({ ...base, msOnPage: PAGE_READ_MIN_MS, visible: false })).toBe(false);
  // ya marcada en la sesión: no vuelve a contar
  marked.add(7);
  expect(shouldMarkPage({ ...base, msOnPage: PAGE_READ_MIN_MS * 4 })).toBe(false);
  // otra página sigue contando
  expect(shouldMarkPage({ ...base, page: 8, msOnPage: PAGE_READ_MIN_MS })).toBe(true);
});

/* ---- Rescoldos: racha con días salvados (streak-reminder) ---- */

/** hoy fijo para los tests de racha: 12-dic-2026 (hora local) */
const HOY = new Date(2026, 11, 12, 12, 0, 0);

function dayOffset(n: number): Date {
  const d = new Date(HOY);
  d.setDate(d.getDate() - n);
  return d;
}

/** dayMap con lectura en los días dados (offset desde HOY; 0 = hoy) */
function mapaDe(...offsets: number[]) {
  const m = new Map<string, { pages: number; minutes: number }>();
  for (const n of offsets) m.set(dayKey(dayOffset(n)), { pages: 5, minutes: 10 });
  return m;
}

test("computeStreakState: historial vacío → todo a cero", () => {
  const s = computeStreakState(new Map(), HOY);
  expect(s.streak).toBe(0);
  expect(s.rescoldos).toBe(0);
  expect(s.frozenDays.size).toBe(0);
});

test("computeStreakState: 7 días seguidos ganan 1 rescoldo", () => {
  const s = computeStreakState(mapaDe(6, 5, 4, 3, 2, 1, 0), HOY);
  expect(s.streak).toBe(7);
  expect(s.rescoldos).toBe(1);
});

test("computeStreakState: el saldo de rescoldos tiene techo de 2", () => {
  const offsets = Array.from({ length: 21 }, (_, i) => 20 - i);
  const s = computeStreakState(mapaDe(...offsets), HOY);
  expect(s.streak).toBe(21);
  expect(s.rescoldos).toBe(2);
});

test("computeStreakState: un día perdido gasta un rescoldo y la racha sigue", () => {
  // leyó de hace 8 a hace 2 días (7 seguidos); ayer no leyó; hoy aún no
  const s = computeStreakState(mapaDe(8, 7, 6, 5, 4, 3, 2), HOY);
  expect(s.streak).toBe(7);
  expect(s.rescoldos).toBe(0);
  expect(s.frozenDays.size).toBe(1);
  expect(s.frozenDays.has(dayKey(dayOffset(1)))).toBe(true);
});

test("computeStreakState: dos días perdidos con un solo rescoldo rompen la racha", () => {
  const s = computeStreakState(mapaDe(9, 8, 7, 6, 5, 4, 3), HOY);
  expect(s.streak).toBe(0);
  expect(s.rescoldos).toBe(0);
  expect(s.frozenDays.size).toBe(1);
});

test("computeStreakState: día perdido sin rescoldos reinicia la racha", () => {
  const s = computeStreakState(mapaDe(4, 3, 2), HOY);
  expect(s.streak).toBe(0);
  expect(s.rescoldos).toBe(0);
});

test("computeStreakState: hoy sin leer aún no gasta ni rompe", () => {
  // 7 días seguidos terminados ayer; hoy todavía no lee
  const s = computeStreakState(mapaDe(7, 6, 5, 4, 3, 2, 1), HOY);
  expect(s.streak).toBe(7);
  expect(s.rescoldos).toBe(1);
  expect(s.frozenDays.size).toBe(0);
});

test("nextReminderAt: sin hora, hora inválida, sin racha o ya leído hoy → null", () => {
  const now = new Date(HOY);
  expect(nextReminderAt({ time: null, streak: 5, readToday: false, now })).toBeNull();
  expect(nextReminderAt({ time: "25:00", streak: 5, readToday: false, now })).toBeNull();
  expect(nextReminderAt({ time: "20:00", streak: 0, readToday: false, now })).toBeNull();
  expect(nextReminderAt({ time: "20:00", streak: 5, readToday: true, now })).toBeNull();
});

test("nextReminderAt: hoy si la hora aún no pasó; mañana si ya pasó", () => {
  const now = new Date(2026, 11, 12, 12, 0, 0);
  const hoy20 = nextReminderAt({ time: "20:00", streak: 5, readToday: false, now });
  expect(hoy20).not.toBeNull();
  expect(hoy20!.getDate()).toBe(12);
  expect(hoy20!.getHours()).toBe(20);
  const manana9 = nextReminderAt({ time: "09:00", streak: 5, readToday: false, now });
  expect(manana9).not.toBeNull();
  expect(manana9!.getDate()).toBe(13);
  expect(manana9!.getHours()).toBe(9);
});

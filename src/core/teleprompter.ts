"use client";

/**
 * Motor del modo teleprompter.
 *
 * Todo lo que es TIMING vive aquí como funciones puras para poder auditarlo
 * con Python (scripts/audit_teleprompter_timing.py) y testearlo con bun
 * (src/lib/*.test.ts) sin montar la UI.
 *
 * Modelo temporal (validado matemáticamente):
 *  - El timeline vive en UNIDADES (letras base), NO en milisegundos: cada
 *    carácter paga 1 unidad y las pausas son múltiplos de unidad. El paso a
 *    ms se hace AL PROGRAMAR cada paso (msPorUnidad(wps)): así cambiar la
 *    velocidad en marcha no reconstruye el flujo ni reinicia el motor
 *    (change fluidez-velocidad) — el ritmo nuevo entra con la letra siguiente.
 *  - La unidad vale 1000 / (wps · LETRAS_POR_PALABRA) ms, con
 *    LETRAS_POR_PALABRA ≈ 6 (media española de palabra + espacio).
 *  - Los signos de puntuación añaden una pausa AL SIGUIENTE carácter,
 *    expresada en unidades (así el ritmo respira igual en todas las
 *    velocidades):
 *        , ; :   →  PAUSA_COMA  (media respiración)
 *        . ? ! … →  PAUSA_PUNTO (respiración completa)
 *  - Las pausas no se acumulan en series ("..." = una pausa, no tres).
 *  - La pausa colgante tras el último carácter se descarta sola.
 *  - Las tarjetas de imagen pagan una espera ABSOLUTA (holdMs) que NO
 *    depende de la velocidad (change teleprompter-pausa-imagen).
 */

import type { PDFDocumentProxy } from "pdfjs-dist";
import { extractPdfPageBlocks, pdfTextItems } from "@/core/pdf-text";

// ---------- Constantes de ritmo (espejadas en scripts/audit_teleprompter_timing.py) ----------

/** Media de letras por palabra en español (incluye el espacio separador). */
export const TELEPROMPTER_LETTERS_PER_WORD = 6;

/** Pausa tras coma / punto y coma / dos puntos, en múltiplos del retardo base. */
export const TELEPROMPTER_COMMA_PAUSE_LETTERS = 4;

/** Pausa tras punto / interrogación / exclamación / suspensivos, en múltiplos del retardo base. */
export const TELEPROMPTER_PERIOD_PAUSE_LETTERS = 9;

/** Pausa tras raya (— o –): el guion largo se lee como una coma ancha. */
export const TELEPROMPTER_DASH_PAUSE_LETTERS = 3;

/** Pausa leve al abrir/cerrar paréntesis: el inciso respira. */
export const TELEPROMPTER_PAREN_PAUSE_LETTERS = 2;

/** Pausa leve al abrir/cerrar comillas de cita: la voz cambia de registro. */
export const TELEPROMPTER_QUOTE_PAUSE_LETTERS = 2;

/** Respiro breve antes de `¿` / `¡` (la voz prepara la pregunta o el grito). */
export const TELEPROMPTER_OPEN_PAUSE_LETTERS = 2;

/** Pausa entre dos bloques de cuerpo: el párrafo nuevo respira. */
export const TELEPROMPTER_PARAGRAPH_PAUSE_LETTERS = 6;

const PUNCT_STRONG = new Set([".", "!", "?", "…"]);
const PUNCT_WEAK = new Set([",", ";", ":"]);
const PUNCT_DASH = new Set(["—", "–"]);
const PUNCT_PAREN = new Set(["(", ")"]);
/** comillas de cita (NO el apóstrofo: partiría «don't» en dos trozos) */
const PUNCT_QUOTE = new Set(["«", "»", "“", "”", '"']);

// ---------- Timeline ----------

/** Carácter de tarjeta de imagen (object replacement char): el paso existe
    para el motor (una celda = un span revelable) pero no se escribe. */
export const TELEPROMPTER_IMAGE_CHAR = "\uFFFC";

export interface TeleprompterStep {
  /** carácter a revelar (TELEPROMPTER_IMAGE_CHAR en tarjetas de imagen) */
  char: string;
  /** unidades de tempo a esperar ANTES de revelar (incluye pausa heredada);
      ms reales = units · msPorUnidad(wps) calculados al programar el paso */
  units: number;
  /** SOLO tarjetas de imagen: espera absoluta en ms, independiente del wps */
  holdMs?: number;
}

// ---------- Flujo continuo: bloques → timeline por carácter ----------

/** Tipos de bloque que llegan del lector (EPUB real; PDF por heurística). */
export type TeleprompterBlockKind = "h1" | "h2" | "h3" | "h4" | "p" | "quote" | "li";

export interface TeleprompterBlock {
  kind: TeleprompterBlockKind;
  text: string;
  /** SOLO EPUB/PDF con figura: tarjeta de imagen entre los bloques. La
      extracción la pone con SRC ya resuelto (dataURL del zip/render) y el
      flujo la presenta entera con una espera fija (holdMs del ajuste). */
  image?: string;
}

/** Pausa antes de un título y antes del cuerpo que lo sigue, en letras. */
export const TELEPROMPTER_HEADING_PAUSE_LETTERS = 12;

/** Coreografía del encabezado: entrada atenuada, fundido y silencio final (ms). */
export const TELEPROMPTER_HEADING_ENTER_MS = 300;
export const TELEPROMPTER_HEADING_FADE_MS = 900;
export const TELEPROMPTER_HEADING_SILENCE_MS = 400;
/** Tiempo mínimo que el motor mantiene un título antes del siguiente paso. */
export const TELEPROMPTER_HEADING_FLOOR_MS =
  TELEPROMPTER_HEADING_ENTER_MS + TELEPROMPTER_HEADING_FADE_MS + TELEPROMPTER_HEADING_SILENCE_MS;

/**
 * Espera real de un encabezado: el piso garantiza que la animación termine,
 * y el término de tempo deja que un wps lento le dé más aire al título.
 */
export function headingHoldMs(wps: number): number {
  return Math.max(
    TELEPROMPTER_HEADING_FLOOR_MS,
    TELEPROMPTER_HEADING_PAUSE_LETTERS * msPorUnidad(wps) + TELEPROMPTER_HEADING_SILENCE_MS
  );
}

/** Duración del fundido compartida con el CSS (`--tp-heading-fade`). */
export function headingFadeMs(wps: number): number {
  return Math.max(TELEPROMPTER_HEADING_FADE_MS, TELEPROMPTER_HEADING_PAUSE_LETTERS * msPorUnidad(wps));
}

/** ms que vale una unidad de tempo a wps palabras/segundo.
    Función de conversión ÚNICA motor ↔ timeline (la espeja el player). */
export function msPorUnidad(wps: number): number {
  return 1000 / (wps * TELEPROMPTER_LETTERS_PER_WORD);
}

/** Con Auto, espera antes de pasar a la página siguiente (ms): que el cambio no sea brusco */
export const TELEPROMPTER_PAGE_TURN_MS = 2000;

export interface TeleprompterStreamBlock extends TeleprompterBlock {
  /** primer carácter del bloque dentro del flujo (los bloques son contiguos) */
  start: number;
  /** caracteres del bloque */
  length: number;
  /** h1-h4: se presenta completo, sin encendido letra a letra */
  heading: boolean;
}
export interface TeleprompterStream {
  steps: TeleprompterStep[];
  blocks: TeleprompterStreamBlock[];
  /** unidades de tempo totales (a ms: totalUnits · msPorUnidad(wps)) */
  totalUnits: number;
}

const isHeadingKind = (kind: TeleprompterBlockKind) =>
  kind === "h1" || kind === "h2" || kind === "h3" || kind === "h4";

/**
 * Flujo de una página: bloques reales → timeline en unidades de tempo.
 * Los títulos aparecen completos: su primer carácter paga la pausa de título
 * (más la que traiga la puntuación anterior) y el resto no añade retardo; el
 * primer carácter del cuerpo tras un título paga otra pausa. Las tarjetas de
 * imagen son UN paso con espera absoluta (`imagenHoldMs`).
 * NOTE: NO recibe wps a propósito — el timeline es el MISMO a cualquier
 * velocidad; el wps solo vive en msPorUnidad() al programar cada paso.
 */
/** Tope de palabras por tarjeta al partir por frases: la frase natural manda,
    pero una retahíla de comas no debe volverse lectura interminable. */
export const TELEPROMPTER_SENTENCE_CARD_WORDS = 45;

/** Tope de caracteres por tarjeta (por si una "frase" no encuentra su punto). */
export const TELEPROMPTER_SENTENCE_CARD_CHARS = 360;

/** Abreviaturas españolas frecuentes: su punto NO cierra frase. */
const ABBREV = /\b(?:sra?\.|dra?\.|uds?\.|etc\.|ej\.|ee\.|uu\.)$/i;

/**
 * ¿El signo en `i` es puntuación de número o de abreviatura, no de frase?
 * `1.500` y `3,14` no pausan ni cortan tarjeta; `Sr.`, `p. ej.` y `EE. UU.`
 * tampoco. Un único helper para el timeline y para el partir-en-frases: así
 * el respiro y el corte visual nunca se contradigan.
 */
function esPuntoNoFrase(chars: readonly string[], i: number): boolean {
  const ch = chars[i];
  if (ch === ",") return /\d/.test(chars[i - 1] ?? "") && /\d/.test(chars[i + 1] ?? "");
  if (ch !== ".") return false;
  if (/\d/.test(chars[i - 1] ?? "") && /\d/.test(chars[i + 1] ?? "")) return true;
  const tras = chars[i + 1] ?? "";
  if (!/(?:\s|$)/.test(tras)) return false;
  const hastaAqui = chars.slice(Math.max(0, i - 16), i + 1).join("");
  if (ABBREV.test(hastaAqui) || /\ba\.\s+c\.$/i.test(hastaAqui)) return true;
  // p. ej. / a. C.: la primera letra también lleva punto
  const sigue = chars.slice(i + 1, i + 6).join("").trimStart();
  return /^(?:ej|c)\./i.test(sigue) && /\b[pa]\.$/i.test(hastaAqui);
}

/** La raya abre si empieza el bloque o sigue a un signo de apertura. */
function esRayaApertura(chars: readonly string[], i: number): boolean {
  const ch = chars[i];
  if (ch !== "—" && ch !== "–") return false;
  return i === 0 || /[¿¡,;:(«"“]/.test(chars[i - 1] ?? "");
}

/** Unidades que el carácter `i` paga ANTES de encenderse. */
function pausaAntes(chars: readonly string[], i: number): number {
  const ch = chars[i];
  if (ch === "¿" || ch === "¡") return TELEPROMPTER_OPEN_PAUSE_LETTERS;
  if (esRayaApertura(chars, i)) return TELEPROMPTER_DASH_PAUSE_LETTERS;
  return 0;
}

/** Unidades de respiro que el carácter `i` deja para el SIGUIENTE. */
function pausaTras(chars: readonly string[], i: number): number {
  const ch = chars[i];
  if (PUNCT_STRONG.has(ch)) {
    return esPuntoNoFrase(chars, i) ? 0 : TELEPROMPTER_PERIOD_PAUSE_LETTERS;
  }
  if (PUNCT_WEAK.has(ch)) {
    return esPuntoNoFrase(chars, i) ? 0 : TELEPROMPTER_COMMA_PAUSE_LETTERS;
  }
  if (PUNCT_DASH.has(ch)) {
    // la raya de apertura ya pagó su respiro antes; la de cierre lo deja aquí
    return esRayaApertura(chars, i) ? 0 : TELEPROMPTER_DASH_PAUSE_LETTERS;
  }
  if (PUNCT_PAREN.has(ch)) return TELEPROMPTER_PAREN_PAUSE_LETTERS;
  if (PUNCT_QUOTE.has(ch)) return TELEPROMPTER_QUOTE_PAUSE_LETTERS;
  return 0;
}

/** Parte un bloque de cuerpo en frases leídas en voz alta: el corte va tras
    . ! ? … y sus cierres (» ” ') — nunca dentro de una palabra, de un número
    (`1.500`, `3,14`) ni de una abreviatura (`Sr.`, `p. ej.`). Las frases se
    agrupan hasta los topes: una tarjeta no es una frase suelta si el grupo
    aún se lee cómodo. */
function partirEnFrases(text: string): string[] {
  const frases: string[] = [];
  let actual = "";
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    actual += ch;
    const esCierre = /[.!?…]/.test(ch);
    if (!esCierre || esPuntoNoFrase(chars, i)) continue;
    // consumir cola de cierre: párrafos pueden traer .» o ." o ...
    let j = i + 1;
    while (j < chars.length && /[»”"')]/.test(chars[j])) {
      actual += chars[j];
      j++;
    }
    i = j - 1;
    frases.push(actual.trim());
    actual = "";
  }
  if (actual.trim()) frases.push(actual.trim());
  return frases.filter(Boolean);
}

/** Agrupa frases en tarjetas hasta los topes (palabras o caracteres). */
function tarjetasDeFrases(text: string): string[] {
  const frases = partirEnFrases(text);
  if (frases.length <= 1) return frases.length === 1 ? frases : [text];
  const tarjetas: string[] = [];
  let card = "";
  for (const frase of frases) {
    const palabras = (card + " " + frase).trim().split(/\s+/).filter(Boolean).length;
    if (card && (palabras > TELEPROMPTER_SENTENCE_CARD_WORDS || (card + " " + frase).length > TELEPROMPTER_SENTENCE_CARD_CHARS)) {
      tarjetas.push(card.trim());
      card = frase;
    } else {
      card = card ? card + " " + frase : frase;
    }
  }
  if (card.trim()) tarjetas.push(card.trim());
  return tarjetas;
}

/** Rango de una palabra dentro de un bloque, en índices de carácter. Incluye
    el espacio que la sigue (el barrido karaoke lo cubre: es el silencio entre
    palabras) y, en la primera, el espacio inicial. */
export interface TeleprompterWordRange {
  start: number;
  end: number;
}

/**
 * Parte un texto en palabras con los MISMOS índices de carácter que usan el
 * timeline y los spans del DOM. Sin texto devuelve vacío; un texto de solo
 * espacios es una única palabra (nada que encender, pero los índices cuadran).
 */
export function teleprompterWordRanges(text: string): TeleprompterWordRange[] {
  const chars = Array.from(text);
  if (chars.length === 0) return [];
  const ranges: TeleprompterWordRange[] = [];
  let start = 0;
  let i = 0;
  while (i < chars.length && /\s/.test(chars[i]!)) i++;
  if (i === chars.length) return [{ start: 0, end: chars.length }];
  while (i < chars.length) {
    while (i < chars.length && !/\s/.test(chars[i]!)) i++;
    while (i < chars.length && /\s/.test(chars[i]!)) i++;
    ranges.push({ start, end: i });
    start = i;
  }
  return ranges;
}

/**
 * Duración del barrido karaoke de una palabra `[start, end)`: el tiempo que
 * el timeline tarda en revelar sus letras DESDE la primera (las unidades de
 * `start+1..últimaLetra`) al wps activo. Ni el espacio que sigue a la palabra
 * ni la pausa tras su puntuación entran: el timeline los paga en los pasos
 * del separador y hasta la siguiente palabra, y son silencio ENTRE palabras,
 * no pronunciación de esta — el barrido llega a completo y la pausa pasa con
 * el subrayado lleno y quieto.
 */
export function teleprompterWordSweepMs(
  steps: readonly TeleprompterStep[],
  start: number,
  end: number,
  wps: number
): number {
  let last = end - 1;
  while (last > start && steps[last] && /\s/.test(steps[last].char)) last--;
  let ms = 0;
  for (let k = start + 1; k <= last; k++) {
    const paso = steps[k];
    ms += paso?.holdMs ?? (paso ? paso.units * msPorUnidad(wps) : 0);
  }
  return Math.max(1, Math.round(ms));
}

export function buildTeleprompterStream(
  blocks: readonly TeleprompterBlock[],
  porFrase = true,
  imagenHoldMs = 5000
): TeleprompterStream {
  const steps: TeleprompterStep[] = [];
  const out: TeleprompterStreamBlock[] = [];
  let pending = 0;
  let prevBody = false; // el bloque anterior fue cuerpo (párrafo, cita, lista)

  for (const block of blocks) {
    // tarjeta de imagen: UN paso, espera absoluta (no respira con la velocidad)
    if (block.image) {
      const start = steps.length;
      const hold = Math.max(500, Math.round(imagenHoldMs));
      steps.push({ char: TELEPROMPTER_IMAGE_CHAR, units: 0, holdMs: hold });
      // el hold YA ES la pausa: una puntuación pendiente del texto anterior no
      // se arrastra a través de la figura (la lámina respira por sí sola)
      pending = 0;
      out.push({ kind: block.kind, text: "", start, length: 1, heading: false, image: block.image });
      prevBody = false;
      continue;
    }
    const text = block.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const heading = isHeadingKind(block.kind);
    // el bloque largo se parte en tarjetas por frase (lectura en voz alta);
    // los títulos se presentan enteros, como una sola tarjeta
    const tarjetas = heading || !porFrase ? [text] : tarjetasDeFrases(text);
    const pausaParrafo = !heading && prevBody;

    for (const [cardIdx, tarjeta] of tarjetas.entries()) {
      const chars = Array.from(tarjeta);
      const start = steps.length;

      for (let j = 0; j < chars.length; j++) {
        const char = chars[j];
        // las pausas no se acumulan: gana la mayor (regla del timeline)
        const parrafo =
          !heading && cardIdx === 0 && j === 0 && pausaParrafo
            ? TELEPROMPTER_PARAGRAPH_PAUSE_LETTERS
            : 0;
        let units = 1 + Math.max(pending, parrafo) + pausaAntes(chars, j);
        pending = 0;
        if (heading) {
          // Cada título tiene su propio respiro, incluso detrás de otro. Se
          // usa max y no suma: el compás anterior no se duplica.
          if (j === 0) {
            units = 1 + Math.max(pending, TELEPROMPTER_HEADING_PAUSE_LETTERS) + pausaAntes(chars, j);
          } else units = 0; // el título se enciende como bloque, no letra a letra
        }
        steps.push({ char, units });
        if (heading) continue;
        pending = Math.max(pending, pausaTras(chars, j));
      }
      // el cuerpo no arranca hasta pasado el respiro del título
      if (heading) pending = Math.max(pending, TELEPROMPTER_HEADING_PAUSE_LETTERS);

      out.push({ kind: block.kind, text: tarjeta, start, length: chars.length, heading });
    }
    prevBody = !heading;
  }

  const totalUnits = steps.reduce((acc, s) => acc + s.units, 0);
  return { steps, blocks: out, totalUnits };
}

// ---------- Ventana viva (offsets por página de la columna) ----------

/** Offsets acumulados de caracteres por página de la ventana: `offsets[k]` es
    la cantidad de caracteres encendibles ANTES de la página k de la ventana
    (las ranuras null aún cargando aportan 0). `offsets.length === pages.length + 1`
    y el último valor es el total del flujo. Con la columna viva
    (teleprompter-cruce-sin-evento) la ventana puede llevar más de dos páginas:
    las ya leídas permanecen encima hasta que el scroll las saca de vista. */
export function teleprompterPageOffsets(charLens: number[]): number[] {
  const out = [0];
  for (const n of charLens) out.push(out[out.length - 1] + Math.max(0, n));
  return out;
}

/** Índice (0-based) de la página de la ventana que contiene el carácter `lit`.
    Las páginas mudas (0 caracteres) no contienen a nadie: el recorrido salta
    a la primera con texto; `lit` al final del flujo cae en la última página. */
export function teleprompterPageContaining(offsets: number[], lit: number): number {
  for (let k = 0; k < offsets.length - 1; k++) {
    if (lit < offsets[k + 1]) return k;
  }
  return Math.max(0, offsets.length - 2);
}

/** Fin (índice global, exclusivo) de la página de la ventana que contiene
    `lit`: el límite natural del encendido «hasta aquí» de la página en curso. */
export function teleprompterPageEnd(offsets: number[], lit: number): number {
  const k = teleprompterPageContaining(offsets, lit);
  return offsets[k + 1] ?? offsets[offsets.length - 1];
}

/**
 * Primer índice de la última línea VISUAL de un tramo, a partir de las `top`
 * de sus spans en orden de flujo. Los caracteres de una misma renglón
 * comparten `top`; la tolerancia de 1 px absorbe el subpíxel. Se usa para dar
 * la página por leída al encenderse su última línea y no un porcentaje fijo.
 */
export function lastLineFirstIndex(tops: readonly number[], from = 0): number {
  if (tops.length === 0) return from;
  const lastTop = tops[tops.length - 1];
  let i = tops.length - 1;
  while (i > 0 && Math.abs(tops[i - 1] - lastTop) <= 1) i -= 1;
  return from + i;
}

/** Cuántas páginas del FRENTE de la ventana son podables en principio: solo
    las que ya quedaron superadas por el carácter activo (`lit >= ` su fin),
    tienen caracteres medibles (su pie existe en el DOM) y dejan como primera
    página retenida una con caracteres — el ancla de la poda necesita un span
    donde apoyarse. NUNCA se poda la última página de la ventana. La condición
    de pantalla (¿el pie ya salió del encuadre?) la mide el hook con spans
    reales: esto es solo el techo teórico. */
export function teleprompterPrunableLimit(offsets: number[], lit: number): number {
  let cut = 0;
  const last = offsets.length - 1;
  while (
    cut + 2 <= last &&
    offsets[cut + 1] > offsets[cut] &&
    lit >= offsets[cut + 1] &&
    offsets[cut + 2] > offsets[cut + 1]
  ) {
    cut += 1;
  }
  return cut;
}

// ---------- Rebobinado (orden inverso y cruce de página) ----------

/** Caracteres visibles de una página (misma normalización que el flujo).
    Cada tarjeta de imagen cuenta como 1: una página ilustrada sin texto NO
    es una página muda — el teleprompter se detiene a mostrarla. */
export function teleprompterCharCount(blocks: readonly TeleprompterBlock[]): number {
  return blocks.reduce(
    (n, b) => n + (b.image ? 1 : Array.from(b.text.replace(/\s+/g, " ").trim()).length),
    0
  );
}

export interface TeleprompterCursor {
  /** página que se está leyendo (1-based) */
  page: number;
  /** caracteres encendidos en la página */
  lit: number;
}

/**
 * Rebobina un carácter. Dentro de la página apaga el último encendido; al
 * cruzar el inicio devuelve la página anterior con `lit === -1` (encendida
 * entera, sin re-tipeo); en la primera página no hay a dónde retroceder.
 */
export function teleprompterRewind(cursor: TeleprompterCursor): TeleprompterCursor | null {
  if (cursor.lit > 0) return { page: cursor.page, lit: cursor.lit - 1 };
  if (cursor.page > 1) return { page: cursor.page - 1, lit: -1 };
  return null;
}

// ---------- Extracción de bloques de la página (pdf.js) ----------

/**
 * Bloques de una página del PDF con la misma heurística que el modo texto
 * (títulos h2/h3 incluidos); así el teleprompter presenta el título completo.
 */
export async function extractPdfPageBlocksForTeleprompter(
  doc: PDFDocumentProxy,
  pageNum: number
): Promise<TeleprompterBlock[]> {
  const page = await doc.getPage(pageNum);
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  // pageWidth activa la lectura por columnas: los PDF two-up (dos páginas de
  // libro por hoja) se extraían con los renglones de ambas páginas fundidos
  return extractPdfPageBlocks(pdfTextItems(content.items), {
    pageHeight: viewport.height,
    pageWidth: viewport.width,
  }).map((b) => ({
    kind: b.kind,
    text: b.text,
  }));
}

import { describe, expect, test } from "bun:test";
import {
  buildTeleprompterStream,
  msPorUnidad,
  teleprompterCharCount,
  teleprompterPageContaining,
  teleprompterPageEnd,
  teleprompterPageOffsets,
  teleprompterPrunableLimit,
  teleprompterRewind,
  teleprompterWordRanges,
  teleprompterWordSweepMs,
  lastLineFirstIndex,
  headingHoldMs,
  headingFadeMs,
  TELEPROMPTER_HEADING_FLOOR_MS,
  TELEPROMPTER_HEADING_FADE_MS,
  TELEPROMPTER_COMMA_PAUSE_LETTERS,
  TELEPROMPTER_DASH_PAUSE_LETTERS,
  TELEPROMPTER_HEADING_PAUSE_LETTERS,
  TELEPROMPTER_OPEN_PAUSE_LETTERS,
  TELEPROMPTER_PARAGRAPH_PAUSE_LETTERS,
  TELEPROMPTER_IMAGE_CHAR,
  TELEPROMPTER_LETTERS_PER_WORD,
  TELEPROMPTER_PERIOD_PAUSE_LETTERS,
  type TeleprompterBlock,
} from "./teleprompter";
import { stepWait } from "./step-timer";

/**
 * Timeline en UNIDADES (change fluidez-velocidad): el flujo es el MISMO a
 * cualquier velocidad — el wps solo entra vía msPorUnidad al programar cada
 * paso. Cambiar la velocidad en marcha no reconstruye nada.
 */

const texto = (t: string): TeleprompterBlock => ({ kind: "p", text: t });

describe("stream en unidades de tempo", () => {
  test("cada letra paga 1 unidad; la puntuación respira en unidades", () => {
    const s = buildTeleprompterStream([texto("Hola.")], false);
    expect(s.steps).toHaveLength(5);
    expect(s.steps.every((p) => p.units >= 1)).toBe(true);
    expect(s.steps[3].char).toBe("a");
    expect(s.steps[4].char).toBe(".");
    const conCola = buildTeleprompterStream([texto("A. B")], false);
    // A(1) .(1) → B paga 1 + PAUSA_PUNTO
    expect(conCola.steps[2].units).toBe(1 + TELEPROMPTER_PERIOD_PAUSE_LETTERS);
    expect(conCola.steps[2].holdMs).toBeUndefined();
  });

  test("coma: el siguiente carácter paga PAUSA_COMA", () => {
    const s = buildTeleprompterStream([texto("A, B")], false);
    expect(s.steps[2].units).toBe(1 + TELEPROMPTER_COMMA_PAUSE_LETTERS);
  });

  test("títulos: se encienden de golpe y el cuerpo paga el respiro", () => {
    const s = buildTeleprompterStream(
      [
        { kind: "h2", text: "Capítulo" },
        texto("El cuerpo."),
      ],
      false
    );
    const titulo = s.steps.slice(0, 8);
    expect(titulo[0].units).toBe(1 + TELEPROMPTER_HEADING_PAUSE_LETTERS);
    expect(titulo.slice(1).every((p) => p.units === 0)).toBe(true);
    const cuerpo = s.steps[8];
    expect(cuerpo.units).toBe(1 + TELEPROMPTER_HEADING_PAUSE_LETTERS);
  });

  test("las unidades NO dependen de la velocidad (sin parámetro wps a propósito)", () => {
    const a = buildTeleprompterStream([texto("Tres palabras aquí.")], false);
    const b = buildTeleprompterStream([texto("Tres palabras aquí.")], false);
    expect(a.totalUnits).toBe(b.totalUnits);
  });

  test("msPorUnidad: 1000 / (wps · 6)", () => {
    expect(msPorUnidad(2.5)).toBeCloseTo(1000 / (2.5 * TELEPROMPTER_LETTERS_PER_WORD), 10);
    expect(msPorUnidad(4)).toBeCloseTo(41.666666666666664, 8);
  });

  test("rebobinado intacto tras la refactor", () => {
    expect(teleprompterRewind({ page: 3, lit: 2 })).toEqual({ page: 3, lit: 1 });
    expect(teleprompterRewind({ page: 3, lit: 0 })).toEqual({ page: 2, lit: -1 });
    expect(teleprompterRewind({ page: 1, lit: 0 })).toBeNull();
  });
});

describe("tarjetas de imagen (P2)", () => {
  test("una figura = UN paso con espera absoluta (holdMs), sin unidades de tempo", () => {
    const s = buildTeleprompterStream(
      [texto("Antes."), { kind: "p", text: "", image: "data:image/png;base64,xx" }, texto("Después.")],
      false,
      7000
    );
    const img = s.steps[6]; // A n t e s . → 6 pasos de texto + imagen
    expect(img.char).toBe(TELEPROMPTER_IMAGE_CHAR);
    expect(img.units).toBe(0);
    expect(img.holdMs).toBe(7000);
    const siguiente = s.steps[7];
    expect(siguiente.char).toBe("D");
    // el flujo no hereda pausas de la imagen (la espera ya fue absoluta)
    expect(siguiente.units).toBe(1);
    expect(s.blocks.some((b) => b.image === "data:image/png;base64,xx")).toBe(true);
  });

  test("el hold se satura abajo (500 ms mínimo) y el texto pure no produce tarjetas", () => {
    const s = buildTeleprompterStream([{ kind: "p", text: "", image: "data:x" }], true, 100);
    expect(s.steps[0].holdMs).toBe(500);
    const sinImg = buildTeleprompterStream([texto("solo texto")], true);
    expect(sinImg.steps.every((p) => p.holdMs === undefined)).toBe(true);
  });

  test("teleprompterCharCount: la figura cuenta como 1 (página ilustrada ≠ página muda)", () => {
    expect(teleprompterCharCount([{ kind: "p", text: "", image: "data:x" }])).toBe(1);
    expect(teleprompterCharCount([texto("Hola"), { kind: "p", text: "", image: "data:x" }])).toBe(5);
    expect(teleprompterCharCount([{ kind: "p", text: "   " }])).toBe(0);
  });
});

describe("step-timer: espera del paso", () => {
  // Nota (teleprompter-solo-continuo): `plannedStepDelay` se jubiló con la
  // pausa de giro del modo clásico — la espera del paso es la del carácter y
  // aquí solo vive el mecanismo de reinicio sin pérdida (`stepWait`).

  test("stepWait: un reinicio del motor no repite la espera completa", () => {
    const now = 5_000;
    const pending = { at: now + 900, lit: 3, win: {} };
    // programado a los 900 ms desde `now`; al reiniciar en now+100 quedan 800
    expect(stepWait(1000, pending, 3, pending.win, now + 100)).toBe(800);
    // otro paso (lit distinto): espera completa
    expect(stepWait(1000, pending, 4, pending.win, now)).toBe(1000);
    // sin pendiente: espera completa
    expect(stepWait(1000, null, 3, null, now)).toBe(1000);
  });
});

describe("columna viva: offsets por página (teleprompter-cruce-sin-evento)", () => {
  test("offsets acumulados; las ranuras null cargando aportan 0", () => {
    expect(teleprompterPageOffsets([3, 5, 2])).toEqual([0, 3, 8, 10]);
    expect(teleprompterPageOffsets([3, 0, 2])).toEqual([0, 3, 3, 5]);
    expect(teleprompterPageOffsets([])).toEqual([0]);
  });

  test("pageContaining: página del carácter activo; las mudas no contienen a nadie", () => {
    const offsets = teleprompterPageOffsets([10, 0, 10, 5]); // [0,10,10,20,25]
    expect(teleprompterPageContaining(offsets, 0)).toBe(0);
    expect(teleprompterPageContaining(offsets, 9)).toBe(0);
    // al filo de una frontera el carácter activo pertenece a la página nueva
    expect(teleprompterPageContaining(offsets, 10)).toBe(2);
    expect(teleprompterPageContaining(offsets, 24)).toBe(3);
    // al final del flujo cae en la última página con texto
    expect(teleprompterPageContaining(offsets, 25)).toBe(3);
  });

  test("pageEnd: fin de la página que contiene al carácter activo", () => {
    const offsets = teleprompterPageOffsets([10, 8, 7]); // [0,10,18,25]
    expect(teleprompterPageEnd(offsets, 0)).toBe(10);
    expect(teleprompterPageEnd(offsets, 9)).toBe(10);
    expect(teleprompterPageEnd(offsets, 10)).toBe(18);
    expect(teleprompterPageEnd(offsets, 24)).toBe(25);
  });

  test("prunableLimit: solo páginas superadas, medibles y con ancla donde podar", () => {
    const offsets = teleprompterPageOffsets([10, 8, 7, 9]); // [0,10,18,25,34]
    // leyendo la primera página: nada podable
    expect(teleprompterPrunableLimit(offsets, 5)).toBe(0);
    // al filo de la frontera (el activo es el primer carácter de la 2ª): la 1ª ya fue
    expect(teleprompterPrunableLimit(offsets, 10)).toBe(1);
    // dos leídas: poda en cadena mientras quede ancla con caracteres
    expect(teleprompterPrunableLimit(offsets, 18)).toBe(2);
    // la última página de la ventana NUNCA se poda
    expect(teleprompterPrunableLimit(offsets, 34)).toBe(3);
  });

  test("prunableLimit: páginas mudas frenan la poda (sin pie que medir ni ancla)", () => {
    // [10, 0, 8]: la muda (offsets iguales) no es podable y frena la cadena
    const offsets = teleprompterPageOffsets([10, 0, 8]); // [0,10,10,18]
    expect(teleprompterPrunableLimit(offsets, 12)).toBe(0);
    // muda al final de la ventana: no hay ancla detrás — nada podable
    const conCola = teleprompterPageOffsets([10, 8, 0]); // [0,10,18,18]
    expect(teleprompterPrunableLimit(conCola, 18)).toBe(1);
  });
});

describe("puntuación española", () => {
  test("miles y decimal no pausan; la abreviatura no corta tarjeta", () => {
    const textoPlano = "El Sr. Pérez pagó 1.500 y 3,14.";
    const s = buildTeleprompterStream([texto(textoPlano)], false);
    const trasSr = textoPlano.indexOf(".") + 1;
    expect(s.steps[trasSr].units).toBe(1); // Sr. no paga pausa de punto
    const coma = textoPlano.indexOf(",");
    expect(s.steps[coma + 1].units).toBe(1); // 3,14 no paga pausa de coma
    const miles = textoPlano.indexOf(".", textoPlano.indexOf("1.500")) + 1;
    expect(s.steps[miles].units).toBe(1); // 1.500 sigue siendo una cifra

    // el agrupador de tarjetas puede juntar frases cortas, pero nunca corta
    // en medio de la cifra ni del tratamiento: el timeline no pausa ahí.
  });

  test("¿ y ¡ respiran antes; la raya respira al abrir y al cerrar", () => {
    const s = buildTeleprompterStream([texto("—Hola —dijo. ¿Vienes?")], false);
    expect(s.steps[0].units).toBe(1 + TELEPROMPTER_DASH_PAUSE_LETTERS);
    const chars = Array.from("—Hola —dijo. ¿Vienes?");
    const cierre = chars.lastIndexOf("—");
    expect(s.steps[cierre + 1].units).toBe(1 + TELEPROMPTER_DASH_PAUSE_LETTERS);
    const aperturaInterrogacion = chars.indexOf("¿");
    expect(s.steps[aperturaInterrogacion].units).toBe(1 + TELEPROMPTER_OPEN_PAUSE_LETTERS);
  });

  test("dos párrafos seguidos respiran; dos tarjetas del mismo bloque no", () => {
    const dos = buildTeleprompterStream([texto("Primero"), texto("Segundo")], false);
    expect(dos.steps[0].units).toBe(1);
    expect(dos.steps[7].units).toBe(1 + TELEPROMPTER_PARAGRAPH_PAUSE_LETTERS);
    const mismo = buildTeleprompterStream([texto("Uno. Dos. Tres.")], true);
    // las tarjetas del mismo bloque se pegan con un espacio: sin pausa extra
    // (el 10 del espacio es la pausa de punto, no la de párrafo)
    expect(mismo.steps[5].units).toBe(1);
  });
});

describe("cadencia de títulos y encabezados", () => {
  const titulo = (t: string): TeleprompterBlock => ({ kind: "h1", text: t });
  const subtitulo = (t: string): TeleprompterBlock => ({ kind: "h2", text: t });

  test("piso de espera: a velocidad alta la animación no se corta", () => {
    // 4 pal/s: 1 unidad = ~42 ms; 12 unidades = ~500 ms. El piso manda.
    expect(headingHoldMs(4.0)).toBe(TELEPROMPTER_HEADING_FLOOR_MS);
    expect(headingFadeMs(4.0)).toBe(TELEPROMPTER_HEADING_FADE_MS);
    // A velocidad lenta el tempo da más aire al título, nunca menos.
    expect(headingHoldMs(0.5)).toBeGreaterThan(TELEPROMPTER_HEADING_FLOOR_MS);
  });

  test("dos títulos seguidos tienen compás propio sin doblar la suma", () => {
    const s = buildTeleprompterStream([titulo("Capítulo I"), subtitulo("La llegada")], false);
    expect(s.blocks[0].heading).toBe(true);
    expect(s.blocks[1].heading).toBe(true);
    const segundo = s.blocks[1].start;
    expect(s.steps[segundo].units).toBeGreaterThanOrEqual(12);
  });
});

describe("última línea visible", () => {
  test("lastLineFirstIndex: localiza el primer carácter del último renglón", () => {
    const tops = [0, 0, 0, 0, 22, 22];
    expect(lastLineFirstIndex(tops)).toBe(4);
    // con offset de página: el índice vuelve al flujo global
    expect(lastLineFirstIndex(tops, 100)).toBe(104);
    // subpíxel: una línea sigue siendo una línea
    expect(lastLineFirstIndex([0.4, 0.2, 0.6, 23.1])).toBe(3);
    // sin medida: el primer carácter de la página
    expect(lastLineFirstIndex([])).toBe(0);
  });
});

describe("palabras del karaoke", () => {
  test("cada rango es una palabra con su espacio: los índices cuadran", () => {
    expect(teleprompterWordRanges("Hola, mundo cruel")).toEqual([
      { start: 0, end: 6 },
      { start: 6, end: 12 },
      { start: 12, end: 17 },
    ]);
  });

  test("el espacio inicial y los signos de apertura van con su palabra", () => {
    // "  ¿Ya? sí" → 0-6 primera (con espacio final), 7-8 segunda
    expect(teleprompterWordRanges("  ¿Ya? sí")).toEqual([
      { start: 0, end: 7 },
      { start: 7, end: 9 },
    ]);
  });

  test("índices por carácter, no por unidad UTF-16", () => {
    // una letra fuera del BMP (par suplente) cuenta como un carácter, igual
    // que en buildTeleprompterStream y en los spans del DOM
    const texto = "𝒜 b";
    expect(teleprompterWordRanges(texto)).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 3 },
    ]);
  });

  test("texto vacío no tiene palabras; solo espacios es una sola", () => {
    expect(teleprompterWordRanges("")).toEqual([]);
    expect(teleprompterWordRanges("   ")).toEqual([{ start: 0, end: 3 }]);
  });
});

describe("barrido de palabra y pausas de puntuación", () => {
  // porFrase=false: los pasos alinean 1:1 con los caracteres del texto
  const texto = "Hola, mundo. Fin";
  const stream = buildTeleprompterStream([{ kind: "p", text: texto }], false);
  const rangos = teleprompterWordRanges(texto);

  test("la pausa vive en el espacio tras la palabra (supuesto del timeline)", () => {
    // el paso del espacio tras la coma paga 1+4; el tras el punto, 1+9
    expect(stream.steps[rangos[0]!.end - 1]!.units).toBe(1 + TELEPROMPTER_COMMA_PAUSE_LETTERS);
    expect(stream.steps[rangos[1]!.end - 1]!.units).toBe(1 + TELEPROMPTER_PERIOD_PAUSE_LETTERS);
  });

  test("el barrido no incluye ni el espacio ni la pausa de su propia puntuación", () => {
    const u = msPorUnidad(4);
    // "Hola," (0..6): pasos 1..4 (o,l,a,",") → 4 unidades; ni espacio ni coma
    expect(teleprompterWordSweepMs(stream.steps, rangos[0]!.start, rangos[0]!.end, 4)).toBe(
      Math.round(4 * u),
    );
    // "mundo." (6..13): pasos 7..11 (u,n,d,o,".") → 5 unidades; ni espacio ni punto
    expect(teleprompterWordSweepMs(stream.steps, rangos[1]!.start, rangos[1]!.end, 4)).toBe(
      Math.round(5 * u),
    );
    // "Fin" (13..16): pasos 14..15 → 2 unidades
    expect(teleprompterWordSweepMs(stream.steps, rangos[2]!.start, rangos[2]!.end, 4)).toBe(
      Math.round(2 * u),
    );
  });

  test("el barrido escala con el wps activo, como el tempo", () => {
    const a4 = teleprompterWordSweepMs(stream.steps, rangos[0]!.start, rangos[0]!.end, 4);
    const a2 = teleprompterWordSweepMs(stream.steps, rangos[0]!.start, rangos[0]!.end, 2);
    expect(a2).toBe(Math.round(4 * msPorUnidad(2)));
  });
});

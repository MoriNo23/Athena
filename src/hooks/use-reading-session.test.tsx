import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useReadingSession } from "@/hooks/use-reading-session";

/**
 * Conteo honesto (change honest-reading-teleprompter): girar mueve la
 * posición, marcar cuenta. Antes `turn()` sumaba el delta de `currentPage`,
 * así que hojear inflaba la racha y la primera página nunca contaba.
 */

type Escritura = {
  url: string;
  body: { currentPage?: number; pagesRead: number; minutes: number };
  keepalive: boolean;
  status: number;
};
const escrituras: Escritura[] = [];
const fetchReal = globalThis.fetch;
let patchStatus = 200;

beforeEach(() => {
  escrituras.length = 0;
  patchStatus = 200;
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/books") {
      return { ok: true, json: async () => ({ books: [] }) } as Response;
    }
    if (init?.method === "PATCH") {
      escrituras.push({
        url,
        body: JSON.parse(String(init.body)),
        keepalive: init.keepalive === true,
        status: patchStatus,
      });
      if (patchStatus !== 200) {
        return { ok: false, status: patchStatus, json: async () => ({ error: "fallo" }) } as Response;
      }
    }
    return { ok: true, json: async () => ({ ok: true }) } as Response;
  }) as typeof fetch;
  jest.useFakeTimers();
});

afterEach(() => {
  cleanup();
  globalThis.fetch = fetchReal;
  jest.useRealTimers();
});

function montar(currentPage = 7, dwellEnabled = false) {
  return renderHook(() =>
    useReadingSession({
      bookId: "b1",
      initialPage: 7,
      currentPage,
      dwellEnabled,
      pauseEnabled: false,
      pauseMinutes: 10,
    })
  );
}

/** Deja correr las microtareas de la cola de flush (el fetch mock resuelve ya) */
async function arrancar() {
  await act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });
}

test("girar guarda currentPage sin subir pagesRead", async () => {
  const { result } = montar();
  await arrancar();
  await act(async () => {
    result.current.turn(8, 7, false, () => "", true);
    await result.current.flushSave(8);
  });
  const patch = escrituras.find((e) => e.url.includes("/api/books/b1"));
  expect(patch?.body.currentPage).toBe(8);
  expect(patch?.body.pagesRead).toBe(0);
});

test("el dwell cuenta la página tras el tiempo mínimo con la pestaña visible", async () => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  const { result } = montar(7, true);
  await arrancar();
  await act(async () => {
    jest.advanceTimersByTime(20_000);
    await Promise.resolve();
  });
  expect(result.current.bookPagesToday).toBe(1);
  expect(escrituras.some((e) => e.body.pagesRead === 1)).toBe(true);
});

test("markPageRead suma una vez por página, aunque se repita", async () => {
  const { result } = montar();
  await arrancar();
  await act(async () => {
    result.current.markPageRead(7);
    await result.current.flushSave();
    result.current.markPageRead(7);
    await result.current.flushSave();
  });
  expect(escrituras.filter((e) => e.body.pagesRead > 0)).toHaveLength(1);
  expect(escrituras[0]?.body.pagesRead).toBe(1);
  expect(result.current.bookPagesToday).toBe(1);
});

test("girar y desmontar dentro del debounce guarda currentPage", async () => {
  const { result, unmount } = montar();
  await arrancar();
  act(() => {
    result.current.turn(8, 7, false, () => "", true);
    result.current.scheduleSave(8);
  });
  unmount();
  const patch = escrituras.find((e) => e.url.includes("/api/books/b1"));
  expect(patch?.body.currentPage).toBe(8);
  expect(patch?.body.pagesRead).toBe(0);
  expect(patch?.keepalive).toBe(true);
});

for (const status of [401, 500]) {
  test(`HTTP ${status}: conserva lo pendiente y reintenta sin duplicar`, async () => {
    patchStatus = status;
    const { result } = montar();
    await arrancar();
    await act(async () => {
      result.current.turn(8, 7, false, () => "", true);
      result.current.markPageRead(8);
    });
    await arrancar();
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0]?.body).toMatchObject({ currentPage: 8, pagesRead: 1 });
    expect(escrituras[0]?.status).toBe(status);

    // El servidor se recupera: el reintento reenvía exactamente lo pendiente
    // (no se perdió ni se duplicó) y por fin confirma page/páginas/minutos.
    patchStatus = 200;
    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    await arrancar();
    expect(escrituras).toHaveLength(2);
    expect(escrituras[1]?.body).toMatchObject({ currentPage: 8, pagesRead: 1, minutes: 0 });
    expect(escrituras[1]?.status).toBe(200);

    // Ya confirmado: otro flush idéntico no manda un PATCH de más.
    await act(async () => {
      await result.current.flushSave(8);
    });
    expect(escrituras).toHaveLength(2);
  });
}

test("visibilitychange (hidden) y pagehide disparan flush con keepalive", async () => {
  const { result } = montar();
  await arrancar();

  act(() => {
    result.current.turn(8, 7, false, () => "", true);
  });
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  document.dispatchEvent(new Event("visibilitychange"));
  await arrancar();

  expect(escrituras).toHaveLength(1);
  expect(escrituras[0]?.body.currentPage).toBe(8);
  expect(escrituras[0]?.keepalive).toBe(true);

  act(() => {
    result.current.turn(9, 8, false, () => "", true);
  });
  window.dispatchEvent(new Event("pagehide"));
  await arrancar();

  expect(escrituras).toHaveLength(2);
  expect(escrituras[1]?.body.currentPage).toBe(9);
  expect(escrituras[1]?.keepalive).toBe(true);
});

test("dos flush concurrentes no duplican el conteo", async () => {
  const { result } = montar();
  await arrancar();
  await act(async () => {
    result.current.markPageRead(8);
    await Promise.all([result.current.flushSave(), result.current.flushSave()]);
  });
  expect(escrituras.filter((e) => e.body.pagesRead > 0)).toHaveLength(1);
  expect(escrituras.reduce((total, e) => total + e.body.pagesRead, 0)).toBe(1);
  expect(result.current.bookPagesToday).toBe(1);
});

test("sin cambios no manda PATCH al montar ni al desmontar", async () => {
  const { result, unmount } = montar();
  await arrancar();
  await act(async () => {
    await result.current.flushSave();
  });
  unmount();
  await Promise.resolve();
  expect(escrituras).toHaveLength(0);
});

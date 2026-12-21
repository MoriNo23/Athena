import { afterEach, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EditBookDialog } from "@/components/library/EditBookDialog";

/**
 * Portada aplicada desde el diálogo: se guarda la ruta persistida que
 * devuelve el servidor (no una URL de vista previa) y no arrastra al estado
 * de la biblioteca el título/autor del borrador que aún no se ha guardado.
 */

const fetchReal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchReal;
  cleanup();
});

type Guardado = {
  id: string;
  title?: string;
  author?: string | null;
  coverPath?: string | null;
  dailyGoal?: number | null;
  extras?: unknown;
};

async function vaciarMicrotareas() {
  await act(async () => {
    for (let i = 0; i < 60; i++) await Promise.resolve();
  });
}

test("aplicar portada usa el libro del servidor; guardar la ficha no manda la URL de vista previa", async () => {
  const guardados: Guardado[] = [];
  const parchesMeta: Record<string, unknown>[] = [];
  const fetchFalso = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const metodo = init?.method ?? "GET";
    if (url.endsWith("/api/books/libro-1/cover") && metodo === "POST") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          book: {
            id: "libro-1",
            title: "Título persistido",
            author: "Autora persistida",
            coverPath: "/uploads/libro-1-cover.png",
          },
        }),
      } as Response;
    }
    if (url.endsWith("/api/books/libro-1/meta") && metodo === "PATCH") {
      const body = JSON.parse(String(init?.body)) as { title: string; author: string | null; dailyGoal: number | null };
      parchesMeta.push(body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ book: body }),
      } as Response;
    }
    if (url.endsWith("/api/books/libro-1") && metodo === "PATCH") {
      return { ok: true, status: 200, json: async () => ({ book: {} }) } as Response;
    }
    // APIs de búsqueda de portada/sinopsis: sin resultados
    return { ok: true, status: 200, json: async () => ({ docs: [], items: [] }) } as Response;
  }) as unknown as typeof fetch;
  globalThis.fetch = fetchFalso;

  const book = {
    id: "libro-1",
    title: "Título persistido",
    author: "Autora persistida",
    coverPath: null,
    dailyGoal: null,
    extras: null,
  };
  render(
    <EditBookDialog book={book} defaultGoal={20} open onOpenChange={() => {}} onSaved={(b) => guardados.push(b)} />
  );

  fireEvent.change(screen.getByTestId("edit-title"), { target: { value: "Borrador sin guardar" } });
  fireEvent.change(screen.getByTestId("edit-author"), { target: { value: "Autor borrador" } });

  // Radix monta el diálogo en un portal fuera del container del render
  const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement | null;
  expect(fileInput !== null).toBe(true);
  const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "portada.png", {
    type: "image/png",
  });
  fireEvent.change(fileInput!, { target: { files: [file] } });
  await vaciarMicrotareas();

  const trasPortada = guardados[0];
  expect(trasPortada).toBeDefined();
  expect(trasPortada.coverPath).toBe("/uploads/libro-1-cover.png");
  expect(trasPortada.title).toBe("Título persistido");
  expect(trasPortada.author).toBe("Autora persistida");
  expect(screen.getByTestId("edit-cover-preview").getAttribute("src")).toMatch(
    /^\/api\/books\/libro-1\/cover\?v=\d+$/
  );
  expect(JSON.stringify(guardados)).not.toContain("/api/books/libro-1/cover");

  fireEvent.click(screen.getByTestId("edit-save"));
  await vaciarMicrotareas();

  expect(parchesMeta[0]?.title).toBe("Borrador sin guardar");
  expect(parchesMeta[0]?.author).toBe("Autor borrador");
  const trasGuardar = guardados[guardados.length - 1];
  expect(trasGuardar.title).toBe("Borrador sin guardar");
  expect(trasGuardar.author).toBe("Autor borrador");
  expect(trasGuardar.coverPath).toBeUndefined();
  expect(JSON.stringify(guardados)).not.toContain("/api/books/libro-1/cover");
});

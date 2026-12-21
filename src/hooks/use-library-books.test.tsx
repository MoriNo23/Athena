import { afterEach, expect, test } from "bun:test";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useLibraryBooks, type BookWithSessions } from "@/hooks/use-library-books";

const fetchReal = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = fetchReal;
  cleanup();
});

function libro(patch: Partial<BookWithSessions> = {}): BookWithSessions {
  return {
    id: "libro-1",
    title: "Libro",
    author: "Autora",
    fileName: "libro.pdf",
    filePath: "/uploads/libro-1.pdf",
    coverPath: null,
    coverUrl: null,
    totalPages: 10,
    currentPage: 1,
    milestones: null,
    dailyGoal: null,
    companionPath: null,
    companionPages: null,
    extras: null,
    finishedAt: null,
    readCount: 0,
    badge: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    lastReadAt: null,
    sessions: [],
    ...patch,
  };
}

async function cargar() {
  const { result } = renderHook(() => useLibraryBooks());
  globalThis.fetch = (async () =>
    ({
      ok: true,
      status: 200,
      json: async () => ({ books: [libro()] }),
    }) as Response) as unknown as typeof fetch;
  await act(async () => {
    await result.current.fetchBooks();
  });
  return result;
}

test("updateBook con coverPath recalcula coverUrl con cache-bust inmediato", async () => {
  const result = await cargar();
  expect(result.current.books?.[0].coverUrl).toBeNull();

  act(() => {
    result.current.updateBook({ id: "libro-1", coverPath: "/uploads/libro-1-cover.png" });
  });
  expect(result.current.books?.[0].coverPath).toBe("/uploads/libro-1-cover.png");
  expect(result.current.books?.[0].coverUrl).toMatch(/^\/api\/books\/libro-1\/cover\?v=\d+$/);
});

test("un parche sin coverPath (título/meta) no toca la portada", async () => {
  const result = await cargar();
  act(() => {
    result.current.updateBook({
      id: "libro-1",
      title: "Nuevo título",
      coverPath: "/uploads/libro-1-cover.png",
    });
  });
  const coverUrl = result.current.books?.[0].coverUrl;
  expect(coverUrl).toMatch(/^\/api\/books\/libro-1\/cover\?v=\d+$/);

  act(() => {
    result.current.updateBook({ id: "libro-1", title: "Otro título" });
  });
  expect(result.current.books?.[0].title).toBe("Otro título");
  expect(result.current.books?.[0].coverUrl).toBe(coverUrl);
});

import { afterEach, expect, test } from "bun:test";
import { normalizeSynopsis, searchAuthors, searchSynopsis } from "./book-metadata";

const fetchReal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchReal;
});

test("normalizeSynopsis: acepta HTML, string y objeto { value }", () => {
  expect(normalizeSynopsis("<p>Una  novela\n  breve.</p>")).toBe("Una novela breve.");
  expect(normalizeSynopsis({ type: "text", value: "  Otra sinopsis  " })).toBe("Otra sinopsis");
  expect(normalizeSynopsis(null)).toBe("");
  expect(normalizeSynopsis(42)).toBe("");
});

test("searchSynopsis: Google Books manda y no consulta OpenLibrary", async () => {
  const urls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    if (url.includes("googleapis")) {
      return {
        ok: true,
        json: async () => ({ items: [{ volumeInfo: { description: "<b>Una novela.</b>" } }] }),
      } as Response;
    }
    throw new Error("OpenLibrary no debería consultarse");
  }) as typeof fetch;
  expect(await searchSynopsis("El libro", "La autora")).toEqual({
    text: "Una novela.",
    source: "googlebooks",
  });
  expect(urls).toHaveLength(1);
  const q = new URL(urls[0]!);
  expect(q.searchParams.get("q")).toContain("intitle:El libro");
  expect(q.searchParams.get("q")).toContain("inauthor:La autora");
});

test("searchSynopsis: sin descripción en Google, cae a OpenLibrary", async () => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("googleapis")) {
      return { ok: true, json: async () => ({ items: [{ volumeInfo: {} }] }) } as Response;
    }
    if (url.includes("openlibrary.org/search.json")) {
      return { ok: true, json: async () => ({ docs: [{ key: "/works/OL1W" }] }) } as Response;
    }
    if (url.includes("/works/OL1W.json")) {
      return { ok: true, json: async () => ({ description: { value: "  Sinopsis  de obra " } }) } as Response;
    }
    throw new Error(`URL inesperada: ${url}`);
  }) as typeof fetch;
  expect(await searchSynopsis("El libro", "")).toEqual({
    text: "Sinopsis de obra",
    source: "openlibrary",
  });
});

test("searchSynopsis: sin red devuelve null y sin título no consulta", async () => {
  globalThis.fetch = (async () => {
    throw new Error("sin red");
  }) as unknown as typeof fetch;
  expect(await searchSynopsis("El libro", "")).toBeNull();
  expect(await searchSynopsis("", "Autor")).toBeNull();
});

test("searchAuthors: cleans and deduplicates Google Books authors in order", async () => {
  globalThis.fetch = (async () =>
    ({
      ok: true,
      json: async () => ({
        items: [
          { volumeInfo: { authors: ["  Ada  de Mileto ", "Otra Autora"] } },
          { volumeInfo: { authors: ["ada de mileto", "Tercer Autor\n"] } },
        ],
      }),
    }) as Response) as unknown as typeof fetch;
  expect(await searchAuthors("La casa de la sabiduría")).toEqual([
    "Ada de Mileto",
    "Otra Autora",
    "Tercer Autor",
  ]);
});

test("searchAuthors: falls back to OpenLibrary when Google has no authors", async () => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("googleapis")) {
      return { ok: true, json: async () => ({ items: [{}] }) } as Response;
    }
    if (url.includes("openlibrary.org/search.json")) {
      return {
        ok: true,
        json: async () => ({ docs: [{ author_name: ["Uno"] }, { author_name: ["Uno", "Dos"] }] }),
      } as Response;
    }
    throw new Error(`URL inesperada: ${url}`);
  }) as typeof fetch;
  expect(await searchAuthors("Un título")).toEqual(["Uno", "Dos"]);
});

test("searchAuthors: without network or title it returns an empty list", async () => {
  globalThis.fetch = (async () => {
    throw new Error("sin red");
  }) as unknown as typeof fetch;
  expect(await searchAuthors("Un título")).toEqual([]);
  expect(await searchAuthors("   ")).toEqual([]);
});

test("searchAuthors: strips bracketed import noise when the full title yields nothing", async () => {
  const queries: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("googleapis")) {
      return { ok: false, status: 429, json: async () => ({}) } as Response;
    }
    const q = new URL(url);
    queries.push(q.searchParams.get("title") ?? "");
    if (q.searchParams.get("title") === "El hombre que calculaba") {
      return { ok: true, json: async () => ({ docs: [{ author_name: ["Malba Tahan"] }] }) } as Response;
    }
    return { ok: true, json: async () => ({ docs: [] }) } as Response;
  }) as typeof fetch;
  expect(
    await searchAuthors("El hombre que calculaba (Malba Tahan [Tahan, Malba]) (z library.sk, z lib.sk)")
  ).toEqual(["Malba Tahan"]);
  expect(queries).toContain("El hombre que calculaba");
});

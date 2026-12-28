/**
 * API integration routes sharing one temporary Athena home:
 * - cover upload/download with real image validation, size cap and SSRF guard
 * - conditional sync/book CAS and legacy sender-wins manual push
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import express from "express";
import type { Server } from "node:http";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { db, _resetDbParaTests } from "@/lib/db";
import { MAX_COVER_BYTES } from "@/core/cover";
import { descargarPortadaRemota, type HostResolver } from "../server/cover";

const PNG_PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64"
);
const JPEG_MIN = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
]);
const WEBP_MIN = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x10, 0x00, 0x00, 0x00]),
  Buffer.from("WEBPVP8 "),
  Buffer.alloc(8),
]);

let casa: string;
let athenaHomeOriginal: string | undefined;
let databaseUrlOriginal: string | undefined;
let servidor: Server;
let baseUrl: string;

beforeAll(async () => {
  athenaHomeOriginal = process.env.ATHENA_HOME;
  databaseUrlOriginal = process.env.DATABASE_URL;
  casa = mkdtempSync(path.join(tmpdir(), "athena-cover-"));
  process.env.ATHENA_HOME = casa;
  delete process.env.DATABASE_URL;
  _resetDbParaTests();

  // importar DESPUÉS de fijar ATHENA_HOME: UPLOAD_DIR se resuelve al cargar
  const { api } = await import("../server/api");
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use("/api", api);
  await new Promise<void>((resolve, reject) => {
    servidor = app.listen(0, "127.0.0.1", () => resolve());
    servidor.once("error", reject);
  });
  const direccion = servidor.address();
  if (!direccion || typeof direccion !== "object") throw new Error("El servidor de prueba no tiene puerto");
  baseUrl = `http://127.0.0.1:${direccion.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => servidor.close(() => resolve()));
  _resetDbParaTests();
  if (athenaHomeOriginal === undefined) delete process.env.ATHENA_HOME;
  else process.env.ATHENA_HOME = athenaHomeOriginal;
  if (databaseUrlOriginal === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = databaseUrlOriginal;
  rmSync(casa, { recursive: true, force: true });
});

async function crearLibro(id: string) {
  return db.book.create({
    data: {
      id,
      title: `Libro ${id}`,
      author: "Autora",
      fileName: `${id}.pdf`,
      filePath: `/uploads/${id}.pdf`,
      totalPages: 10,
    },
  });
}

function archivo(bytes: Buffer, nombre: string, tipo: string): FormData {
  const fd = new FormData();
  fd.append("file", new File([new Uint8Array(bytes)], nombre, { type: tipo }));
  return fd;
}

async function subirPortada(id: string, bytes: Buffer, nombre: string, tipo: string) {
  return fetch(`${baseUrl}/api/books/${id}/cover`, {
    method: "POST",
    body: archivo(bytes, nombre, tipo),
  });
}

async function postUrl(id: string, url: string) {
  return fetch(`${baseUrl}/api/books/${id}/cover`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
}

describe("POST/GET /api/books/:id/cover", () => {
  test("multipart: guarda png real, actualiza BD, responde { ok, book } y lo sirve con su MIME", async () => {
    const libro = await crearLibro("bcover-png");
    const res = await subirPortada(libro.id, PNG_PIXEL, "portada.png", "image/png");
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; book: { id: string; title: string; coverPath: string } };
    expect(data.ok).toBe(true);
    expect(data.book.id).toBe(libro.id);
    expect(data.book.coverPath).toBe(`/uploads/${libro.id}-cover.png`);

    const fila = await db.book.findUnique({ where: { id: libro.id } });
    expect((fila as { coverPath: string | null }).coverPath).toBe(`/uploads/${libro.id}-cover.png`);
    expect(existsSync(path.join(casa, "uploads", `${libro.id}-cover.png`))).toBe(true);

    const get = await fetch(`${baseUrl}/api/books/${libro.id}/cover`);
    expect(get.status).toBe(200);
    expect(get.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await get.arrayBuffer()).equals(PNG_PIXEL)).toBe(true);
  });

  test("acepta jpeg y webp, reemplaza la portada y borra el fichero anterior", async () => {
    const libro = await crearLibro("bcover-jpg");
    const png = await subirPortada(libro.id, PNG_PIXEL, "a.png", "image/png");
    expect(png.status).toBe(200);
    expect(existsSync(path.join(casa, "uploads", `${libro.id}-cover.png`))).toBe(true);

    const jpg = await subirPortada(libro.id, JPEG_MIN, "b.jpg", "image/jpeg");
    expect(jpg.status).toBe(200);
    const dataJpg = (await jpg.json()) as { ok: boolean; book: { coverPath: string } };
    expect(dataJpg.book.coverPath).toBe(`/uploads/${libro.id}-cover.jpg`);
    expect(existsSync(path.join(casa, "uploads", `${libro.id}-cover.png`))).toBe(false);
    expect(existsSync(path.join(casa, "uploads", `${libro.id}-cover.jpg`))).toBe(true);

    const getJpg = await fetch(`${baseUrl}/api/books/${libro.id}/cover`);
    expect(getJpg.headers.get("content-type")).toBe("image/jpeg");

    const webp = await subirPortada(libro.id, WEBP_MIN, "c.webp", "image/webp");
    expect(webp.status).toBe(200);
    const dataWebp = (await webp.json()) as { ok: boolean; book: { coverPath: string } };
    expect(dataWebp.book.coverPath).toBe(`/uploads/${libro.id}-cover.webp`);
    const getWebp = await fetch(`${baseUrl}/api/books/${libro.id}/cover`);
    expect(getWebp.headers.get("content-type")).toBe("image/webp");
  });

  test("valida magic bytes: texto disfrazado de image/png → 415 y no toca la BD", async () => {
    const libro = await crearLibro("bcover-mal");
    const res = await subirPortada(libro.id, Buffer.from("no soy una imagen"), "falsa.png", "image/png");
    expect(res.status).toBe(415);
    const data = (await res.json()) as { error?: string };
    expect(data.error).toContain("PNG, JPG o WebP");
    const fila = await db.book.findUnique({ where: { id: libro.id } });
    expect((fila as { coverPath: string | null }).coverPath).toBeNull();
    expect(existsSync(path.join(casa, "uploads", `${libro.id}-cover.png`))).toBe(false);
  });

  test("rechaza más de 8 MB con 413 sin crear portada", async () => {
    const libro = await crearLibro("bcover-grande");
    const enorme = Buffer.alloc(MAX_COVER_BYTES + 1);
    PNG_PIXEL.copy(enorme, 0);
    const res = await subirPortada(libro.id, enorme, "grande.png", "image/png");
    expect(res.status).toBe(413);
    const fila = await db.book.findUnique({ where: { id: libro.id } });
    expect((fila as { coverPath: string | null }).coverPath).toBeNull();
  });

  test("JSON { url }: rechaza http, localhost y redes privadas (SSRF) sin red", async () => {
    const libro = await crearLibro("bcover-url");
    for (const url of [
      "http://example.com/portada.png",
      "https://localhost/portada.png",
      "https://127.0.0.1/portada.png",
      "https://10.0.0.8/portada.png",
      "https://192.168.1.20/portada.png",
      "https://[::1]/portada.png",
      "file:///etc/passwd",
    ]) {
      const res = await postUrl(libro.id, url);
      expect(res.status).toBe(400);
      const data = (await res.json()) as { error?: string };
      expect(typeof data.error).toBe("string");
    }
    const fila = await db.book.findUnique({ where: { id: libro.id } });
    expect((fila as { coverPath: string | null }).coverPath).toBeNull();
  });

  test("JSON { url } ausente y libro inexistente tienen errores claros", async () => {
    const libro = await crearLibro("bcover-sinurl");
    const vacio = await fetch(`${baseUrl}/api/books/${libro.id}/cover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(vacio.status).toBe(400);

    const noExiste = await fetch(`${baseUrl}/api/books/no-existe/cover`, {
      method: "POST",
      body: archivo(PNG_PIXEL, "c.png", "image/png"),
    });
    expect(noExiste.status).toBe(404);
  });
});

describe("descargarPortadaRemota", () => {
  const resolverPublico: HostResolver = async () => ["93.184.216.34"];
  const imagen = (bytes = PNG_PIXEL) => new Response(bytes, { status: 200 });

  test("descarga https con redirección manual a otro host público", async () => {
    const visitas: string[] = [];
    const fetchFalso = (async (input: RequestInfo | URL) => {
      const url = String(input);
      visitas.push(url);
      if (url === "https://example.org/portada.png") {
        return new Response(null, { status: 302, headers: { location: "https://cdn.example.net/real.png" } });
      }
      return imagen();
    }) as unknown as typeof fetch;

    const res = await descargarPortadaRemota("https://example.org/portada.png", {
      fetchImpl: fetchFalso,
      resolveHost: resolverPublico,
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.bytes.equals(PNG_PIXEL)).toBe(true);
    expect(visitas).toEqual(["https://example.org/portada.png", "https://cdn.example.net/real.png"]);
  });

  test("rechaza redirecciones a http, a IP privada o sin destino", async () => {
    const casos = [
      { location: "http://example.org/portada.png" },
      { location: "https://127.0.0.1/portada.png" },
      { location: "" },
    ];
    for (const caso of casos) {
      const fetchFalso = (async () =>
        new Response(null, {
          status: 302,
          headers: caso.location ? { location: caso.location } : undefined,
        })) as unknown as typeof fetch;
      const res = await descargarPortadaRemota("https://example.org/portada.png", {
        fetchImpl: fetchFalso,
        resolveHost: resolverPublico,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect([400, 502]).toContain(res.status);
    }
  });

  test("bloquea DNS que resuelve a una IP privada y no llama a fetch", async () => {
    let llamadas = 0;
    const fetchFalso = (async () => {
      llamadas++;
      return imagen();
    }) as unknown as typeof fetch;
    const res = await descargarPortadaRemota("https://example.org/portada.png", {
      fetchImpl: fetchFalso,
      resolveHost: async () => ["10.0.0.9"],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(400);
    expect(llamadas).toBe(0);
  });

  test("limita las redirecciones", async () => {
    const fetchFalso = (async () =>
      new Response(null, { status: 302, headers: { location: "https://example.org/otra.png" } })) as unknown as typeof fetch;
    const res = await descargarPortadaRemota("https://example.org/portada.png", {
      fetchImpl: fetchFalso,
      resolveHost: resolverPublico,
      maxRedirects: 1,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(502);
  });

  test("rechaza cuerpos por encima del tope", async () => {
    const fetchFalso = (async () => new Response(Buffer.alloc(64, 1), { status: 200 })) as unknown as typeof fetch;
    const res = await descargarPortadaRemota("https://example.org/portada.png", {
      fetchImpl: fetchFalso,
      resolveHost: resolverPublico,
      maxBytes: 32,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(413);
  });

  test("corta por timeout y devuelve 504", async () => {
    const fetchCuelga = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted) reject(new Error("abortado"));
        signal?.addEventListener("abort", () => reject(new Error("abortado")), { once: true });
      })) as unknown as typeof fetch;
    const res = await descargarPortadaRemota("https://example.org/portada.png", {
      fetchImpl: fetchCuelga,
      resolveHost: resolverPublico,
      timeoutMs: 20,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(504);
  });
});
async function crearLibroSync(id: string, lastReadAt: string | null, currentPage: number) {
  return db.book.create({
    data: {
      id,
      title: "Servidor",
      author: "Autora",
      fileName: `${id}.pdf`,
      filePath: `/uploads/${id}.pdf`,
      totalPages: 100,
      currentPage,
      lastReadAt: lastReadAt ? new Date(lastReadAt) : null,
    },
  });
}

function carga(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    title: "Móvil",
    author: "Autora",
    fileName: `${id}.pdf`,
    totalPages: 100,
    currentPage: 25,
    lastReadAt: "2026-12-20T11:00:00.000Z",
    ...extra,
  };
}

async function postSyncBook(payload: Record<string, unknown>) {
  const fd = new FormData();
  fd.append("book", JSON.stringify(payload));
  return fetch(`${baseUrl}/api/sync/book`, { method: "POST", body: fd });
}

describe("POST /api/sync/book con base condicional", () => {
  test("devuelve 409 y no toca progreso ni sesiones si el servidor cambió", async () => {
    const id = "bsyncrace01";
    await crearLibroSync(id, "2026-12-20T12:00:00.000Z", 40);
    await db.readingSession.create({
      data: { bookId: id, pagesRead: 8, minutes: 12, date: new Date("2026-12-20T10:00:00Z") },
    });

    const res = await postSyncBook(
      carga(id, {
        syncBase: { lastReadAt: "2026-12-20T10:00:00.000Z", currentPage: 20 },
        sessions: [{ pagesRead: 3, minutes: 4, date: "2026-12-20T11:00:00.000Z" }],
      })
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);

    const libro = await db.book.findUnique({ where: { id } });
    expect(libro!.currentPage).toBe(40);
    expect((libro!.lastReadAt as Date).toISOString()).toBe("2026-12-20T12:00:00.000Z");
    const sesiones = await db.readingSession.findMany({ where: { bookId: id } });
    expect(sesiones).toHaveLength(1);
    expect(sesiones[0].pagesRead).toBe(8);
  });

  test("escribe si la base coincide con el estado actual del servidor", async () => {
    const id = "bsyncok001";
    await crearLibroSync(id, "2026-12-20T10:00:00.000Z", 20);
    const res = await postSyncBook(
      carga(id, {
        syncBase: { lastReadAt: "2026-12-20T10:00:00.000Z", currentPage: 20 },
      })
    );
    expect(res.status).toBe(200);
    const libro = await db.book.findUnique({ where: { id } });
    expect(libro!.currentPage).toBe(25);
    expect((libro!.lastReadAt as Date).toISOString()).toBe("2026-12-20T11:00:00.000Z");
  });

  test("la copia manual sin syncBase conserva el comportamiento de que el móvil manda", async () => {
    const id = "bsyncmanual";
    await crearLibroSync(id, "2026-12-20T12:00:00.000Z", 40);
    const res = await postSyncBook(carga(id));
    expect(res.status).toBe(200);
    const libro = await db.book.findUnique({ where: { id } });
    expect(libro!.currentPage).toBe(25);
  });

  test("auto-sync con syncBase null no pisa un libro que apareció tras el GET", async () => {
    const id = "bsyncabsence";
    await crearLibroSync(id, "2026-12-20T12:00:00.000Z", 80);
    const res = await postSyncBook(carga(id, { currentPage: 10, syncBase: null }));
    expect(res.status).toBe(409);
    const libro = await db.book.findUnique({ where: { id } });
    expect(libro!.currentPage).toBe(80);
    expect((libro!.lastReadAt as Date).toISOString()).toBe("2026-12-20T12:00:00.000Z");
  });

  test("la base con lastReadAt null usa el CAS IS NULL y actualiza", async () => {
    const id = "bsyncnull01";
    await crearLibroSync(id, null, 20);
    const res = await postSyncBook(
      carga(id, {
        lastReadAt: null,
        syncBase: { lastReadAt: null, currentPage: 20 },
      })
    );
    expect(res.status).toBe(200);
    const libro = await db.book.findUnique({ where: { id } });
    expect(libro!.currentPage).toBe(25);
    expect(libro!.lastReadAt).toBeNull();
  });

  test("si el servidor cambia entre la precomprobación y el CAS, devuelve 409 sin aplicar", async () => {
    const id = "bsynccas001";
    await crearLibroSync(id, "2026-12-20T10:00:00.000Z", 20);
    const original = db.book.updateMany;
    db.book.updateMany = async (opts) => {
      await db.book.update({
        where: { id },
        data: { currentPage: 80, lastReadAt: new Date("2026-12-20T12:00:00.000Z") },
      });
      return original.call(db.book, opts);
    };
    let res: Response;
    try {
      res = await postSyncBook(
        carga(id, {
          currentPage: 25,
          lastReadAt: "2026-12-20T11:00:00.000Z",
          syncBase: { lastReadAt: "2026-12-20T10:00:00.000Z", currentPage: 20 },
        })
      );
    } finally {
      db.book.updateMany = original;
    }
    expect(res.status).toBe(409);
    const libro = await db.book.findUnique({ where: { id } });
    expect(libro!.currentPage).toBe(80);
    expect((libro!.lastReadAt as Date).toISOString()).toBe("2026-12-20T12:00:00.000Z");
  });
});

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import express from "express";
import type { Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { db, _resetDbParaTests } from "@/lib/db";

let casa: string;
let athenaHomeOriginal: string | undefined;
let databaseUrlOriginal: string | undefined;
let servidor: Server;
let baseUrl: string;

beforeAll(async () => {
  athenaHomeOriginal = process.env.ATHENA_HOME;
  databaseUrlOriginal = process.env.DATABASE_URL;
  casa = mkdtempSync(path.join(tmpdir(), "athena-sync-route-"));
  process.env.ATHENA_HOME = casa;
  delete process.env.DATABASE_URL;
  _resetDbParaTests();

  const { api } = await import("../server/api");
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use("/api", api);
  await new Promise<void>((resolve, reject) => {
    servidor = app.listen(0, "127.0.0.1", () => resolve());
    servidor.once("error", reject);
  });
  const direccion = servidor.address();
  if (!direccion || typeof direccion !== "object") throw new Error("Servidor sin puerto");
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

async function crearLibro(id: string, lastReadAt: string | null, currentPage: number) {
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
    await crearLibro(id, "2026-12-20T12:00:00.000Z", 40);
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
    await crearLibro(id, "2026-12-20T10:00:00.000Z", 20);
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
    await crearLibro(id, "2026-12-20T12:00:00.000Z", 40);
    const res = await postSyncBook(carga(id));
    expect(res.status).toBe(200);
    const libro = await db.book.findUnique({ where: { id } });
    expect(libro!.currentPage).toBe(25);
  });

  test("auto-sync con syncBase null no pisa un libro que apareció tras el GET", async () => {
    const id = "bsyncabsence";
    await crearLibro(id, "2026-12-20T12:00:00.000Z", 80);
    const res = await postSyncBook(carga(id, { currentPage: 10, syncBase: null }));
    expect(res.status).toBe(409);
    const libro = await db.book.findUnique({ where: { id } });
    expect(libro!.currentPage).toBe(80);
    expect((libro!.lastReadAt as Date).toISOString()).toBe("2026-12-20T12:00:00.000Z");
  });

  test("la base con lastReadAt null usa el CAS IS NULL y actualiza", async () => {
    const id = "bsyncnull01";
    await crearLibro(id, null, 20);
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
    await crearLibro(id, "2026-12-20T10:00:00.000Z", 20);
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

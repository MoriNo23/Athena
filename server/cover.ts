/**
 * Descarga segura de una portada remota (POST /api/books/:id/cover con
 * `{ url }`): solo https, host público comprobado por DNS (anti-SSRF),
 * redirecciones manuales y limitadas, timeout y tope de bytes.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { MAX_COVER_BYTES, coverUrlAllowed, isPublicIp, normalizeHost } from "@/core/cover";

const MAX_REDIRECTS = 3;
const DOWNLOAD_TIMEOUT_MS = 10_000;
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

export type HostResolver = (hostname: string) => Promise<string[]>;

async function resolverDns(hostname: string): Promise<string[]> {
  const direcciones = await lookup(hostname, { all: true, verbatim: true });
  return direcciones.map((d) => d.address);
}

export interface RemoteCoverOptions {
  fetchImpl?: typeof fetch;
  resolveHost?: HostResolver;
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
}

export type RemoteCoverResult =
  | { ok: true; bytes: Buffer }
  | { ok: false; status: number; error: string };

async function hostResuelvePublico(url: URL, resolver: HostResolver): Promise<"ok" | "privado" | "sin-resolver"> {
  const host = normalizeHost(url.hostname);
  if (isIP(host)) return isPublicIp(host) ? "ok" : "privado";
  try {
    const ips = await resolver(host);
    if (ips.length === 0) return "sin-resolver";
    return ips.every((ip) => isPublicIp(ip)) ? "ok" : "privado";
  } catch {
    return "sin-resolver";
  }
}

async function leerLimitado(res: Response, maxBytes: number): Promise<Buffer | null> {
  if (!res.body) {
    const bytes = Buffer.from(await res.arrayBuffer());
    return bytes.length > maxBytes ? null : bytes;
  }
  const lector = res.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await lector.cancel();
        } catch {
          /* ya cancelado */
        }
        return null;
      }
      partes.push(value);
    }
  } finally {
    lector.releaseLock();
  }
  return Buffer.concat(partes, total);
}

/** Descarga una imagen remota con las salvaguardas de SSRF/tiempo/tamaño. */
export async function descargarPortadaRemota(
  rawUrl: string,
  opts: RemoteCoverOptions = {}
): Promise<RemoteCoverResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const resolver = opts.resolveHost ?? resolverDns;
  const timeoutMs = opts.timeoutMs ?? DOWNLOAD_TIMEOUT_MS;
  const maxRedirects = opts.maxRedirects ?? MAX_REDIRECTS;
  const maxBytes = opts.maxBytes ?? MAX_COVER_BYTES;

  let actual = coverUrlAllowed(rawUrl);
  if (!actual) {
    return { ok: false, status: 400, error: "La URL de la portada debe ser una https pública" };
  }

  const ctrl = new AbortController();
  const reloj = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    for (let saltos = 0; ; saltos++) {
      const estado = await hostResuelvePublico(actual, resolver);
      if (estado === "privado") {
        return { ok: false, status: 400, error: "La URL de la portada apunta a una red privada" };
      }
      if (estado === "sin-resolver") {
        return { ok: false, status: 502, error: "No se pudo resolver el host de la portada" };
      }

      const res = await fetchImpl(actual.toString(), {
        method: "GET",
        redirect: "manual",
        signal: ctrl.signal,
        headers: {
          Accept: "image/png,image/jpeg,image/webp,image/*;q=0.5",
          "User-Agent": "Athena/1.0 (cover download)",
        },
      });

      if (REDIRECT_STATUS.has(res.status)) {
        const loc = res.headers.get("location");
        try {
          await res.body?.cancel();
        } catch {
          /* sin cuerpo que cancelar */
        }
        if (!loc) return { ok: false, status: 502, error: "La portada redirigió sin destino" };
        if (saltos >= maxRedirects) {
          return { ok: false, status: 502, error: "La URL de la portada redirige demasiadas veces" };
        }
        let destino: URL | null = null;
        try {
          destino = coverUrlAllowed(new URL(loc, actual).toString());
        } catch {
          destino = null;
        }
        if (!destino) {
          return { ok: false, status: 400, error: "La portada redirige a una dirección no permitida" };
        }
        actual = destino;
        continue;
      }

      if (!res.ok) {
        try {
          await res.body?.cancel();
        } catch {
          /* sin cuerpo que cancelar */
        }
        return { ok: false, status: 502, error: "No se pudo descargar la portada" };
      }

      const declarado = res.headers.get("content-length");
      if (declarado && Number(declarado) > maxBytes) {
        try {
          await res.body?.cancel();
        } catch {
          /* sin cuerpo que cancelar */
        }
        return { ok: false, status: 413, error: "La portada pasa de 8 MB" };
      }

      const bytes = await leerLimitado(res, maxBytes);
      if (!bytes) return { ok: false, status: 413, error: "La portada pasa de 8 MB" };
      return { ok: true, bytes };
    }
  } catch {
    if (ctrl.signal.aborted) {
      return { ok: false, status: 504, error: "La descarga de la portada tardó demasiado" };
    }
    return { ok: false, status: 502, error: "No se pudo descargar la portada" };
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Reglas puras de la portada: formato real por magic bytes, MIME por
 * extensión, URL remota permitida (https pública, sin SSRF) y la URL con la
 * que la app sirve una portada guardada. Sin Express ni disco: las comparten
 * `server/` y la UI.
 */

/** Tope razonable para una portada (mismo margen que el fondo del teleprompter). */
export const MAX_COVER_BYTES = 8 * 1024 * 1024;

export type CoverFormat = "png" | "jpg" | "webp";

export interface CoverImageKind {
  format: CoverFormat;
  ext: CoverFormat;
  mime: "image/png" | "image/jpeg" | "image/webp";
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MIME_POR_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

function empiezaPor(bytes: Uint8Array, magia: number[], desde = 0): boolean {
  if (bytes.length < desde + magia.length) return false;
  for (let i = 0; i < magia.length; i++) {
    if (bytes[desde + i] !== magia[i]) return false;
  }
  return true;
}

function textoAscii(bytes: Uint8Array, desde: number, largo: number): string {
  if (bytes.length < desde + largo) return "";
  let out = "";
  for (let i = 0; i < largo; i++) out += String.fromCharCode(bytes[desde + i]);
  return out;
}

/** Detecta el formato REAL de la imagen por sus magic bytes (no por el MIME declarado). */
export function detectCoverImage(bytes: Uint8Array): CoverImageKind | null {
  if (empiezaPor(bytes, PNG_MAGIC)) {
    return { format: "png", ext: "png", mime: "image/png" };
  }
  // JPEG: SOI (FF D8) + inicio de marcador (FF)
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { format: "jpg", ext: "jpg", mime: "image/jpeg" };
  }
  // WebP: contenedor RIFF con marca WEBP en el offset 8
  if (bytes.length >= 12 && textoAscii(bytes, 0, 4) === "RIFF" && textoAscii(bytes, 8, 4) === "WEBP") {
    return { format: "webp", ext: "webp", mime: "image/webp" };
  }
  return null;
}

/** Content-Type correcto para servir una portada según su extensión. */
export function coverMimeForPath(filePath: string): string {
  const punto = filePath.lastIndexOf(".");
  if (punto < 0) return "application/octet-stream";
  return MIME_POR_EXT[filePath.slice(punto).toLowerCase()] ?? "application/octet-stream";
}

/**
 * URL con la que la app sirve una portada guardada. Las guardadas en
 * `/uploads/` pasan por la ruta de la app (nunca por el estático); las data
 * URL de la app APK se respetan tal cual. `revision` añade cache-bust.
 */
export function portadaUrlDe(
  book: { id: string; coverPath: string | null },
  revision?: string | number
): string | null {
  const ruta = book.coverPath;
  if (!ruta) return null;
  if (ruta.startsWith("data:")) return ruta;
  if (!ruta.startsWith("/uploads/")) return ruta;
  const bust =
    revision !== undefined && revision !== "" ? `?v=${encodeURIComponent(String(revision))}` : "";
  return `/api/books/${book.id}/cover${bust}`;
}

/* ────────────────────────── IPs y hosts públicos ───────────────────────── */

function parseIpv4(ip: string): number[] | null {
  const partes = ip.split(".");
  if (partes.length !== 4) return null;
  const out: number[] = [];
  for (const p of partes) {
    if (!/^(0|[1-9]\d{0,2})$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    out.push(n);
  }
  return out;
}

function ipv4Publica(o: number[]): boolean {
  const [a, b, c] = o;
  if (a === 0) return false; // 0.0.0.0/8
  if (a === 10) return false; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return false; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return false; // loopback
  if (a === 169 && b === 254) return false; // link-local
  if (a === 172 && b >= 16 && b <= 31) return false; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return false; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return false; // TEST-NET-1
  if (a === 192 && b === 168) return false; // 192.168.0.0/16
  if (a === 192 && b === 88 && c === 99) return false; // 6to4 relay
  if (a === 198 && (b === 18 || b === 19)) return false; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
  if (a >= 224) return false; // multicast, reservado y broadcast
  return true;
}

function parseIpv6(ip: string): number[] | null {
  const s = ip.toLowerCase();
  if (!s.includes(":") || s.includes("%")) return null;
  const lados = s.split("::");
  if (lados.length > 2) return null;

  const parseLado = (lado: string): number[] | null => {
    if (lado === "") return [];
    const out: number[] = [];
    for (const token of lado.split(":")) {
      if (token === "") return null;
      if (token.includes(".")) {
        const v4 = parseIpv4(token);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        out.push(parseInt(token, 16));
      }
    }
    return out;
  };

  if (lados.length === 1) {
    const grupos = parseLado(lados[0]);
    return grupos && grupos.length === 8 ? grupos : null;
  }
  const izquierda = parseLado(lados[0]);
  const derecha = parseLado(lados[1]);
  if (!izquierda || !derecha) return null;
  const faltan = 8 - izquierda.length - derecha.length;
  if (faltan < 1) return null;
  return [...izquierda, ...new Array<number>(faltan).fill(0), ...derecha];
}

/** true si la dirección IP es pública/enrutable (no loopback, privada, link-local...). */
export function isPublicIp(address: string): boolean {
  const limpio = address.trim().replace(/^\[|\]$/g, "");
  const v4 = parseIpv4(limpio);
  if (v4) return ipv4Publica(v4);
  const g = parseIpv6(limpio);
  if (!g) return false;

  // IPv4-mapped (::ffff:0:0/96) e IPv4-compatible (::/96): manda el IPv4 embebido
  if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && (g[5] === 0xffff || g[5] === 0)) {
    return ipv4Publica([g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff]);
  }
  // 6to4: el IPv4 va en los grupos 1-2
  if (g[0] === 0x2002) {
    return ipv4Publica([g[1] >> 8, g[1] & 0xff, g[2] >> 8, g[2] & 0xff]);
  }
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) return false; // NAT64
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return false; // 100::/64 discard
  if (g[0] === 0x2001 && g[1] === 0x0000) return false; // Teredo
  if (g[0] === 0x2001 && g[1] === 0x0002 && g[2] === 0) return false; // benchmarking
  if (g[0] === 0x2001 && (g[1] & 0xfff0) === 0x0020) return false; // ORCHIDv2
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if ((g[0] & 0xfe00) === 0xfc00) return false; // ULA fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return false; // link-local
  if ((g[0] & 0xffc0) === 0xfec0) return false; // site-local (deprecado)
  if ((g[0] & 0xff00) === 0xff00) return false; // multicast
  return true;
}

const HOSTS_PRIVADOS = new Set(["localhost", "metadata.google.internal"]);
const SUFIJOS_PRIVADOS = [".localhost", ".local", ".internal", ".localdomain", ".lan", ".home.arpa"];

/** Normaliza el host de una URL: minúsculas, sin corchetes IPv6 ni punto final. */
export function normalizeHost(hostname: string): string {
  let host = hostname.trim().toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  return host.replace(/\.+$/, "");
}

/**
 * Valida la URL de una portada remota antes de descargarla: solo https, sin
 * credenciales y con un host que no sea localhost ni una IP privada literal.
 * La resolución DNS se comprueba aparte, en el servidor (I/O).
 */
export function coverUrlAllowed(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = normalizeHost(url.hostname);
  if (!host) return null;
  if (parseIpv4(host) || parseIpv6(host)) return isPublicIp(host) ? url : null;
  if (HOSTS_PRIVADOS.has(host)) return null;
  if (SUFIJOS_PRIVADOS.some((sufijo) => host.endsWith(sufijo))) return null;
  // Un nombre de una sola etiqueta («intranet», «router») es de red local.
  if (!host.includes(".")) return null;
  return url;
}

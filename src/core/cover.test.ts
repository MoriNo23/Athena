/**
 * Reglas puras de portada: magic bytes (no MIME declarado), MIME por
 * extensión, URL remota https pública (anti-SSRF) y URL de la app.
 */
import { describe, expect, test } from "bun:test";
import {
  MAX_COVER_BYTES,
  coverMimeForPath,
  coverUrlAllowed,
  detectCoverImage,
  isPublicIp,
  normalizeHost,
  portadaUrlDe,
} from "@/core/cover";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const WEBP = Uint8Array.from([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]);

describe("detectCoverImage (magic bytes)", () => {
  test("reconoce png, jpeg y webp reales", () => {
    expect(detectCoverImage(PNG)).toEqual({ format: "png", ext: "png", mime: "image/png" });
    expect(detectCoverImage(JPG)).toEqual({ format: "jpg", ext: "jpg", mime: "image/jpeg" });
    expect(detectCoverImage(WEBP)).toEqual({ format: "webp", ext: "webp", mime: "image/webp" });
  });

  test("no se fía del nombre/MIME: rechaza texto, SVG, GIF, PDF y RIFF no-WebP", () => {
    expect(detectCoverImage(new Uint8Array())).toBeNull();
    expect(detectCoverImage(Buffer.from("<svg xmlns=...>"))).toBeNull();
    expect(detectCoverImage(Buffer.from("GIF89a......"))).toBeNull();
    expect(detectCoverImage(Buffer.from("%PDF-1.7"))).toBeNull();
    expect(detectCoverImage(Buffer.from("RIFF____WAVE"))).toBeNull();
    expect(detectCoverImage(Buffer.from("RIFF"))).toBeNull();
  });

  test("el tope de tamaño es razonable (8 MB)", () => {
    expect(MAX_COVER_BYTES).toBe(8 * 1024 * 1024);
  });
});

describe("coverMimeForPath", () => {
  test("sirve el Content-Type correcto según la extensión", () => {
    expect(coverMimeForPath("/uploads/b1-cover.png")).toBe("image/png");
    expect(coverMimeForPath("/uploads/b1-cover.jpg")).toBe("image/jpeg");
    expect(coverMimeForPath("/uploads/b1-cover.JPEG")).toBe("image/jpeg");
    expect(coverMimeForPath("/uploads/b1-cover.webp")).toBe("image/webp");
    expect(coverMimeForPath("/uploads/sin-extension")).toBe("application/octet-stream");
  });
});

describe("portadaUrlDe", () => {
  test("uploads pasan por la ruta de la app y admiten cache-bust", () => {
    expect(portadaUrlDe({ id: "b1", coverPath: "/uploads/b1-cover.png" })).toBe("/api/books/b1/cover");
    expect(portadaUrlDe({ id: "b1", coverPath: "/uploads/b1-cover.png" }, 123)).toBe("/api/books/b1/cover?v=123");
    expect(portadaUrlDe({ id: "b1", coverPath: null })).toBeNull();
  });

  test("data URLs (APK) y rutas ajenas se respetan tal cual", () => {
    expect(portadaUrlDe({ id: "b1", coverPath: "data:image/png;base64,AA" })).toBe("data:image/png;base64,AA");
    expect(portadaUrlDe({ id: "b1", coverPath: "https://cdn.example/c.png" })).toBe("https://cdn.example/c.png");
  });
});

describe("coverUrlAllowed (anti-SSRF)", () => {
  test("acepta https de un dominio público", () => {
    const url = coverUrlAllowed("https://covers.openlibrary.org/b/id/1-L.jpg");
    expect(url?.hostname).toBe("covers.openlibrary.org");
    expect(coverUrlAllowed("https://www.googleapis.com/books/v1/volumes?q=x") != null).toBe(true);
    expect(coverUrlAllowed("https://93.184.216.34/cover.png") != null).toBe(true);
    expect(coverUrlAllowed("https://[2606:4700:4700::1111]/cover.png") != null).toBe(true);
  });

  test("rechaza esquemas que no son https", () => {
    expect(coverUrlAllowed("http://covers.openlibrary.org/b/id/1-L.jpg")).toBeNull();
    expect(coverUrlAllowed("file:///etc/passwd")).toBeNull();
    expect(coverUrlAllowed("data:image/png;base64,AA")).toBeNull();
    expect(coverUrlAllowed("ftp://example.com/a.png")).toBeNull();
    expect(coverUrlAllowed("no-es-una-url")).toBeNull();
  });

  test("rechaza localhost, dominios internos y credenciales en la URL", () => {
    for (const raw of [
      "https://localhost/cover.png",
      "https://localhost./cover.png",
      "https://sub.localhost/cover.png",
      "https://router.local/cover.png",
      "https://metadata.google.internal/computeMetadata/v1/",
      "https://intranet/cover.png",
      "https://user:pass@example.com/cover.png",
    ]) {
      expect(coverUrlAllowed(raw)).toBeNull();
    }
  });

  test("rechaza IPs privadas/loopback escritas de cualquier forma", () => {
    for (const raw of [
      "https://127.0.0.1/cover.png",
      "https://2130706433/cover.png",
      "https://10.0.0.5/cover.png",
      "https://172.16.0.1/cover.png",
      "https://192.168.1.10/cover.png",
      "https://169.254.169.254/latest/meta-data/",
      "https://100.64.0.1/cover.png",
      "https://0.0.0.0/cover.png",
      "https://[::1]/cover.png",
      "https://[fc00::1]/cover.png",
      "https://[fe80::1]/cover.png",
      "https://[::ffff:127.0.0.1]/cover.png",
      "https://[2001:db8::1]/cover.png",
    ]) {
      expect(coverUrlAllowed(raw)).toBeNull();
    }
  });
});

describe("isPublicIp", () => {
  test("IPv4 pública vs privada", () => {
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("1.1.1.1")).toBe(true);
    expect(isPublicIp("93.184.216.34")).toBe(true);
    expect(isPublicIp("127.0.0.1")).toBe(false);
    expect(isPublicIp("10.1.2.3")).toBe(false);
    expect(isPublicIp("192.168.0.1")).toBe(false);
    expect(isPublicIp("169.254.169.254")).toBe(false);
    expect(isPublicIp("224.0.0.1")).toBe(false);
    expect(isPublicIp("not-an-ip")).toBe(false);
  });

  test("IPv6 pública vs reservada y IPv4 embebida", () => {
    expect(isPublicIp("2606:4700:4700::1111")).toBe(true);
    expect(isPublicIp("2001:4860:4860::8888")).toBe(true);
    expect(isPublicIp("::1")).toBe(false);
    expect(isPublicIp("::")).toBe(false);
    expect(isPublicIp("fc00::1")).toBe(false);
    expect(isPublicIp("fd12:3456::1")).toBe(false);
    expect(isPublicIp("fe80::1")).toBe(false);
    expect(isPublicIp("ff02::1")).toBe(false);
    expect(isPublicIp("2001:db8::1")).toBe(false);
    expect(isPublicIp("::ffff:192.168.1.1")).toBe(false);
    expect(isPublicIp("::ffff:8.8.8.8")).toBe(true);
    expect(isPublicIp("2002:c0a8:0101::1")).toBe(false);
  });

  test("normaliza hosts con corchetes o punto final", () => {
    expect(normalizeHost("[::1]")).toBe("::1");
    expect(normalizeHost("Example.COM.")).toBe("example.com");
  });
});

#!/usr/bin/env node
/**
 * Sincroniza el motor OCR (Tesseract.js + cores LSTM + datos eng/spa) desde
 * node_modules a public/ocr. Los paquetes están fijados en package.json.
 *
 * Son assets estáticos: se sirven desde el propio origen, sin CDN ni red en
 * tiempo de OCR. La carpeta se ignora en git (se regenera en install/build).
 * Idempotente si el sello .version coincide. Uso: node scripts/sync-ocr.mjs [--fuerza]
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODULOS = path.join(raiz, "node_modules");
const DESTINO = path.join(raiz, "public", "ocr");
const SELLO = path.join(DESTINO, ".version");
const fuerzo = process.argv.includes("--fuerza");

const tesseractDir = path.join(MODULOS, "tesseract.js");
const coreDir = path.join(MODULOS, "tesseract.js-core");
const langDirs = {
  eng: path.join(MODULOS, "@tesseract.js-data", "eng", "4.0.0_best_int", "eng.traineddata.gz"),
  spa: path.join(MODULOS, "@tesseract.js-data", "spa", "4.0.0_best_int", "spa.traineddata.gz"),
};

for (const [nombre, ruta] of [
  ["tesseract.js", path.join(tesseractDir, "package.json")],
  ["tesseract.js-core", path.join(coreDir, "package.json")],
  ["@tesseract.js-data/eng", langDirs.eng],
  ["@tesseract.js-data/spa", langDirs.spa],
]) {
  if (!existsSync(ruta)) {
    console.error(`✗ Falta ${nombre} en node_modules — ejecuta antes: bun install`);
    process.exit(1);
  }
}

const version = [
  JSON.parse(readFileSync(path.join(tesseractDir, "package.json"), "utf8")).version,
  JSON.parse(readFileSync(path.join(coreDir, "package.json"), "utf8")).version,
].join("+");

if (!fuerzo && existsSync(SELLO) && readFileSync(SELLO, "utf8") === version) {
  console.log(`▸ OCR assets ya sincronizados (${version})`);
  process.exit(0);
}

rmSync(DESTINO, { recursive: true, force: true });
mkdirSync(path.join(DESTINO, "core"), { recursive: true });
mkdirSync(path.join(DESTINO, "lang"), { recursive: true });

copyFileSync(path.join(tesseractDir, "dist", "tesseract.min.js"), path.join(DESTINO, "tesseract.min.js"));
copyFileSync(path.join(tesseractDir, "dist", "worker.min.js"), path.join(DESTINO, "worker.min.js"));
for (const fichero of [
  "tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm",
  "tesseract-core-lstm.wasm.js",
  "tesseract-core-lstm.wasm",
]) {
  copyFileSync(path.join(coreDir, fichero), path.join(DESTINO, "core", fichero));
}
copyFileSync(langDirs.eng, path.join(DESTINO, "lang", "eng.traineddata.gz"));
copyFileSync(langDirs.spa, path.join(DESTINO, "lang", "spa.traineddata.gz"));
writeFileSync(SELLO, version);
console.log(`✓ OCR assets → public/ocr [tesseract ${version}]`);

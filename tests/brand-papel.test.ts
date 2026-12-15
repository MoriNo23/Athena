/**
 * Athena brand and paper surfaces.
 *
 * The mark is a book under a classical pediment ("el pórtico del libro"):
 * a rounded pediment, two gently bowed pages and a slender terracotta ribbon
 * on a 108-unit grid. The same geometry has to
 * exist in the SVG assets, the React component and both Android vector icons;
 * a change in only one place silently splits the brand in two.
 */
import { describe, test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const RAIZ = dirname(import.meta.dir);
const leer = (rel: string) => readFileSync(join(RAIZ, rel), "utf8");

describe("brand · the book-portico is one drawing everywhere", () => {
  const icon = leer("public/brand/athena-icon.svg");
  const wordmark = leer("public/brand/athena-wordmark.svg");
  const react = leer("src/components/brand/AthenaMark.tsx");
  const vector = leer("android/app/src/main/res/drawable/ic_launcher_foreground.xml");
  const nativeVector = leer("android-native/app/src/main/res/drawable/ic_launcher_foreground.xml");

  const sharedPieces = [
    "M54 19.5 C55 19.5 56 20 56.8 20.7",
    "M54 30.4 C54.8 30.4 55.5 30.7 56.1 31.3",
    "M51 56.5 C44 53.5 33 51 23 50.2",
    "M57 56.5 C64 53.5 75 51 85 50.2",
    "M51.6 56.5 C52.9 56.1 55.1 56.1 56.4 56.5",
  ];

  test("SVG, React and Android vectors share the book-portico geometry", () => {
    for (const [name, source] of [
      ["athena-icon.svg", icon],
      ["athena-wordmark.svg", wordmark],
      ["AthenaMark.tsx", react],
      ["android foreground", vector],
      ["android-native foreground", nativeVector],
    ] as const) {
      for (const piece of sharedPieces) {
        expect(`${name}:${source.includes(piece)}`).toBe(`${name}:true`);
      }
    }
  });

  test("brand palette: ink, marble and terracotta replace bronze and gold", () => {
    for (const source of [icon, wordmark]) {
      expect(source.toUpperCase()).toContain("#17130F");
      expect(source.toUpperCase()).toContain("#F3F0E8");
      expect(source.toUpperCase()).toContain("#DC5A3A");
    }
    for (const source of [icon, wordmark, vector, nativeVector]) {
      expect(source.toUpperCase()).not.toContain("#B58A3A");
      expect(source.toUpperCase()).not.toContain("#E0A94E");
      expect(source.toUpperCase()).not.toContain("#F1EEE6");
    }
    expect(vector.toUpperCase()).toContain("#F3F0E8");
    expect(vector.toUpperCase()).toContain("#DC5A3A");
  });

  test("the wordmark is outlined paths on a self-contained ink plate", () => {
    expect(wordmark).not.toContain("<text");
    expect(wordmark).toContain('aria-label="ATHENA"');
    expect(wordmark).toContain('fill="#17130F"');
    expect(wordmark).not.toContain("@media");
  });

  test("the favicon is the simplified book-portico tile", () => {
    const favicon = leer("public/athena-seal.svg");
    expect(favicon).toContain('viewBox="0 0 64 64"');
    expect(favicon.toUpperCase()).toContain("#17130F");
    expect(favicon.toUpperCase()).toContain("#F3F0E8");
    expect(favicon.toUpperCase()).toContain("#DC5A3A");
    expect(favicon).toContain('fill-rule="evenodd"');
    expect(favicon).not.toContain("<text");
  });

  test("the adaptive icon background is brand ink in both Android projects", () => {
    for (const file of [
      "android/app/src/main/res/values/ic_launcher_background.xml",
      "android-native/app/src/main/res/values/ic_launcher_background.xml",
    ]) {
      const bg = leer(file);
      const value = bg.match(/<color name="ic_launcher_background">(#[0-9A-Fa-f]{6})<\/color>/);
      expect(value).not.toBeNull();
      expect(value![1].toUpperCase()).toBe("#17130F");
    }
  });

  test("both apps render the mark through the same React component", () => {
    expect(leer("src/components/library/LibraryView.tsx")).toContain("AthenaMark");
    expect(leer("src/components/auth/LoginForm.tsx")).toContain("AthenaMark");
    expect(leer("src/components/library/LibraryView.tsx")).not.toContain("AthenaPortico");
  });
});

describe("paper · the textures live in CSS, not images", () => {
  const css = leer("src/styles/globals.css");

  test("notebook (library) and parchment (reader) exist as pure CSS", () => {
    expect(css).toContain(".papel-cuaderno::before");
    expect(css).toContain(".papel-pergamino::before");
    // Not a single URL: no weight in the APK and no extra requests.
    const block = css.slice(css.indexOf(".papel-cuaderno"), css.indexOf(".papel-ficha"));
    expect(block).not.toContain("url(");
  });

  test("the texture never captures the pointer or paints above text", () => {
    for (const className of [".papel-cuaderno::before", ".papel-pergamino::before"]) {
      const start = css.indexOf(className);
      const block = css.slice(start, css.indexOf("}", start));
      expect(block).toContain("pointer-events: none");
      expect(block).toContain("z-index: -1");
    }
  });

  test("the editorial surfaces are wired where they belong", () => {
    expect(leer("src/components/library/LibraryView.tsx")).toContain("editorial-page");
    expect(leer("src/components/library/BookCard.tsx")).toContain("book-row");
    expect(leer("src/components/reader/ReaderStage.tsx")).toContain("papel-pergamino");
  });
});

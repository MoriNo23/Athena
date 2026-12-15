/**
 * Guards for the native Android packaging and release pipeline.
 *
 * These checks read the Gradle project, manifest, workflows and resources so a
 * lost signing rule, a stale Capacitor path or a hardcoded version fails fast
 * in CI instead of surfacing in a published APK.
 */
import { describe, test, expect } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const RAIZ = dirname(import.meta.dir);
const leer = (rel: string) => readFileSync(join(RAIZ, rel), "utf8");

describe("empaquetado nativo · proyecto Android", () => {
  const manifest = leer("android-native/app/src/main/AndroidManifest.xml");

  test("el teclado redimensiona en vez de tapar los inputs", () => {
    expect(manifest).toContain('android:windowSoftInputMode="adjustResize"');
  });

  test("la biblioteca local-first no se copia a la nube", () => {
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain("@xml/data_extraction_rules");
    const reglas = leer("android-native/app/src/main/res/xml/data_extraction_rules.xml");
    expect(reglas).toContain('<exclude domain="root"');
  });

  test("la app nativa conserva el applicationId de la casa", () => {
    const gradle = leer("android-native/app/build.gradle.kts");
    expect(gradle).toContain('applicationId = "com.morino23.athena"');
    expect(gradle).toContain('applicationIdSuffix = ".debug"');
  });

  test("no quedan restos del proyecto Capacitor", () => {
    expect(existsSync(join(RAIZ, "android"))).toBe(false);
    expect(existsSync(join(RAIZ, "capacitor.config.ts"))).toBe(false);
    expect(existsSync(join(RAIZ, "public/athena-offline.js"))).toBe(false);
    expect(existsSync(join(RAIZ, "scripts/build-apk-web.mjs"))).toBe(false);
    const pkg = JSON.parse(leer("package.json")) as {
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(Object.keys(deps).filter((k) => k.startsWith("@capacitor"))).toEqual([]);
    expect(Object.keys(pkg.scripts ?? {}).filter((k) => k === "apk:sync" || k === "apk:web")).toEqual([]);
  });
});

describe("empaquetado nativo · firma release", () => {
  const gradle = leer("android-native/app/build.gradle.kts");

  test("el keystore no está trackeado por git", () => {
    expect(existsSync(join(RAIZ, "android-native/keystore"))).toBe(false);
  });

  test("el build nativo lee la firma de los secretos del CI", () => {
    expect(gradle).toContain("ANDROID_KEYSTORE_BASE64");
    expect(gradle).toContain("ANDROID_KEYSTORE_PATH");
    expect(gradle).toContain("ANDROID_STORE_PASSWORD");
    expect(gradle).toContain("ANDROID_KEY_ALIAS");
    expect(gradle).toContain("ANDROID_KEY_PASSWORD");
  });

  test("la huella del keystore está fijada en el build", () => {
    expect(gradle).toMatch(/expectedFingerprint\s*=\s*"[0-9a-f]{64}"/);
  });

  test("el workflow se para si falta un secreto de firma", () => {
    const wf = leer(".github/workflows/release-android.yml");
    expect(wf).toContain("Check signing secrets");
    expect(wf).toContain("ANDROID_KEY_ALIAS: ${{ secrets.ANDROID_KEY_ALIAS }}");
    expect(wf).toContain(":app:testDebugUnitTest");
    expect(wf).toContain(":app:assembleRelease");
    expect(wf.indexOf("./gradlew :app:testDebugUnitTest")).toBeLessThan(
      wf.indexOf("./gradlew :app:assembleRelease")
    );
  });

  test("el workflow compila el proyecto nativo y no Capacitor", () => {
    const wf = leer(".github/workflows/release-android.yml");
    expect(wf).toContain("cd android-native");
    expect(wf).not.toContain("apk:sync");
    expect(wf).not.toContain("android/gradlew");
    expect(wf).toContain("Athena-v");
  });
});

describe("empaquetado nativo · versionado", () => {
  const gradle = leer("android-native/app/build.gradle.kts");
  const pkg = JSON.parse(leer("package.json")) as { version: string };

  test("versionName/versionCode nacen de package.json sin sombrearse", () => {
    expect(gradle).toContain("../package.json");
    expect(gradle).toContain("appVersionName");
    expect(gradle).toContain("appVersionCode");
    expect(gradle).toContain("versionName = appVersionName");
    expect(gradle).toContain("versionCode = appVersionCode");
    expect(gradle).not.toMatch(/versionName\s*=\s*versionName\b/);
    expect(gradle).not.toMatch(/versionCode\s*=\s*versionCode\b/);
    expect(gradle).not.toMatch(/versionName\s*=\s*"/);
    expect(gradle).not.toMatch(/versionCode\s*=\s*\d/);
  });

  test("la versión es semver con tres partes", () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  test("el CI ejecuta los tests JVM nativos", () => {
    const ci = leer(".github/workflows/ci.yml");
    expect(ci).toContain("android-native:");
    expect(ci).toContain(":app:testDebugUnitTest");
    expect(ci).toContain("android-native/**");
  });

  test("gradle.properties no fija una ruta de JDK local", () => {
    expect(leer("android-native/gradle.properties")).not.toContain("org.gradle.java.home");
  });
});

describe("empaquetado nativo · iconos", () => {
  test("el adaptive icon apunta a los vectores, no a PNG heredados", () => {
    for (const name of ["ic_launcher.xml", "ic_launcher_round.xml"]) {
      const xml = leer(`android-native/app/src/main/res/mipmap-anydpi-v26/${name}`);
      const iconTags = xml
        .split("\n")
        .map((line) => line.trim())
        .filter((line) =>
          ["<adaptive-icon", "<background", "<foreground", "<monochrome"].some((tag) => line.startsWith(tag))
        )
        .join("\n");
      expect(iconTags).toContain("@drawable/ic_launcher_foreground");
      expect(iconTags).toContain("@drawable/ic_launcher_monochrome");
      expect(iconTags).toContain("@color/ic_launcher_background");
      expect(iconTags).not.toContain("@mipmap/");
    }
    expect(existsSync(join(RAIZ, "android-native/app/src/main/res/drawable/ic_launcher_foreground.xml"))).toBe(true);
    expect(existsSync(join(RAIZ, "android-native/app/src/main/res/drawable/ic_launcher_monochrome.xml"))).toBe(true);
    expect(existsSync(join(RAIZ, "android-native/app/src/main/res/drawable/ic_notification.xml"))).toBe(true);
  });

  test("no quedan PNG foreground de la plantilla vieja", () => {
    for (const dpi of ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"]) {
      expect(existsSync(join(RAIZ, `android-native/app/src/main/res/mipmap-${dpi}/ic_launcher_foreground.png`))).toBe(false);
    }
  });
});

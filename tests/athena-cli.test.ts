import { Database } from "bun:sqlite";
import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  linkSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const RAIZ = join(import.meta.dir, "..");
const CLI = join(RAIZ, "scripts/athena");
const temporales: string[] = [];

afterAll(() => {
  for (const dir of temporales) rmSync(dir, { recursive: true, force: true });
});

function temporal(prefijo: string): string {
  const dir = mkdtempSync(join(tmpdir(), `athena-${prefijo}-`));
  temporales.push(dir);
  return dir;
}

function correr(hlocal: string, ...args: string[]) {
  return spawnSync("bash", [CLI, ...args], {
    env: { ...process.env, ATHENA_HOME: hlocal },
    encoding: "utf8",
  });
}

function crearBiblioteca(): { casa: string; db: Database } {
  const casa = temporal("origen");
  mkdirSync(join(casa, "db"), { recursive: true });
  mkdirSync(join(casa, "uploads"), { recursive: true });
  writeFileSync(join(casa, "db/config.json"), '{"reading":{"dailyGoal":20}}\n');
  writeFileSync(join(casa, "uploads/libro.pdf"), "%PDF-1.4 ejemplo");
  const db = new Database(join(casa, "db/custom.db"));
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(`
    CREATE TABLE Marker (id INTEGER PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO Marker (value) VALUES ('antes-de-la-copia');
  `);
  return { casa, db };
}

function respaldar(casa: string): { archivo: string; destino: string } {
  const destino = temporal("copias");
  const r = correr(casa, "backup", destino);
  expect(r.status).toBe(0);
  const nombre = readdirSync(destino).find((f) => f.endsWith(".tar.gz"));
  expect(nombre).toBeDefined();
  return { archivo: join(destino, nombre!), destino };
}

describe("athena backup/restore", () => {
  test("copia una BD WAL en uso y restore la recupera completa en una casa vacía", () => {
    const { casa, db } = crearBiblioteca();
    const { archivo } = respaldar(casa);
    // Una escritura posterior no debe colarse en la instantánea ya hecha.
    db.exec("INSERT INTO Marker (value) VALUES ('despues-de-la-copia')");
    db.close();

    const nueva = temporal("restaurada");
    const r = correr(nueva, "restore", archivo);
    expect(r.status).toBe(0);

    const restaurada = new Database(join(nueva, "db/custom.db"), { readonly: true });
    const filas = restaurada.query("SELECT value FROM Marker ORDER BY id").all() as { value: string }[];
    restaurada.close();
    expect(filas).toEqual([{ value: "antes-de-la-copia" }]);
    expect(readFileSync(join(nueva, "db/config.json"), "utf8")).toContain('"dailyGoal":20');
    expect(readFileSync(join(nueva, "uploads/libro.pdf"), "utf8")).toBe("%PDF-1.4 ejemplo");
  });

  test("restore se niega a pisar una biblioteca existente", () => {
    const { casa, db } = crearBiblioteca();
    db.close();
    const { archivo } = respaldar(casa);

    const existente = temporal("existente");
    mkdirSync(join(existente, "db"), { recursive: true });
    writeFileSync(join(existente, "db/custom.db"), "no tocar");
    const r = correr(existente, "restore", archivo);
    expect(r.status).not.toBe(0);
    expect(r.stderr + r.stdout).toContain("ya tiene datos");
    expect(readFileSync(join(existente, "db/custom.db"), "utf8")).toBe("no tocar");
  });

  test("restore se niega si la casa solo tiene un .gitkeep y no deja una restauración parcial", () => {
    const { casa, db } = crearBiblioteca();
    db.close();
    const { archivo } = respaldar(casa);

    const existente = temporal("gitkeep");
    mkdirSync(join(existente, "uploads"), { recursive: true });
    writeFileSync(join(existente, "uploads/.gitkeep"), "");
    const r = correr(existente, "restore", archivo);
    expect(r.status).not.toBe(0);
    expect(r.stderr + r.stdout).toContain("ya tiene datos");
    expect(existsSync(join(existente, "db/custom.db"))).toBe(false);
    expect(existsSync(join(existente, "uploads/.gitkeep"))).toBe(true);
  });

  test("doctor avisa si Java no es JDK 21 y lo confirma cuando sí lo es", () => {
    const casa = temporal("doctor");
    const bin = temporal("fake-java");
    const fakeJava = join(bin, "java");
    const fakeJavac = join(bin, "javac");
    writeFileSync(fakeJavac, "#!/bin/sh\nexit 0\n");
    chmodSync(fakeJavac, 0o755);
    const ejecutarDoctor = (version: string) => {
      writeFileSync(fakeJava, `#!/bin/sh\necho 'openjdk version "${version}" 2026-01-01' >&2\n`);
      chmodSync(fakeJava, 0o755);
      return spawnSync("bash", [CLI, "doctor"], {
        env: {
          ...process.env,
          ATHENA_HOME: casa,
          JAVA_HOME: "",
          PATH: `${bin}:${process.env.PATH}`,
        },
        encoding: "utf8",
      });
    };

    const malo = ejecutarDoctor("25.0.5.1");
    expect(malo.status).toBe(0);
    expect(malo.stdout + malo.stderr).toContain("pide JDK 21");

    const bueno = ejecutarDoctor("21.0.9");
    expect(bueno.status).toBe(0);
    expect(bueno.stdout + bueno.stderr).toContain("JDK 21 para Android");
    expect(bueno.stdout + bueno.stderr).not.toContain("pide JDK 21");
  });

  test("doctor prefiere JAVA_HOME aunque el java del PATH sea otro", () => {
    const casa = temporal("doctor-java-home");
    const pathBin = temporal("path-java25");
    const fakePathJava = join(pathBin, "java");
    writeFileSync(fakePathJava, '#!/bin/sh\necho \'openjdk version "25.0.5.1" 2026-01-01\' >&2\n');
    chmodSync(fakePathJava, 0o755);

    const jdk21 = temporal("jdk21");
    mkdirSync(join(jdk21, "bin"), { recursive: true });
    const fakeHomeJava = join(jdk21, "bin/java");
    writeFileSync(fakeHomeJava, '#!/bin/sh\necho \'openjdk version "21.0.9" 2026-01-01\' >&2\n');
    chmodSync(fakeHomeJava, 0o755);
    const fakeHomeJavac = join(jdk21, "bin/javac");
    writeFileSync(fakeHomeJavac, "#!/bin/sh\nexit 0\n");
    chmodSync(fakeHomeJavac, 0o755);

    const r = spawnSync("bash", [CLI, "doctor"], {
      env: {
        ...process.env,
        ATHENA_HOME: casa,
        JAVA_HOME: jdk21,
        PATH: `${pathBin}:${process.env.PATH}`,
      },
      encoding: "utf8",
    });
    expect(r.status).toBe(0);
    expect(r.stdout + r.stderr).toContain("JDK 21 para Android, vía JAVA_HOME");
    expect(r.stdout + r.stderr).not.toContain("pide JDK 21");
  });

  test("doctor avisa si JAVA_HOME está definido pero no tiene bin/java", () => {
    const casa = temporal("doctor-bad-home");
    const jdkRoto = temporal("java-home-roto");
    const r = spawnSync("bash", [CLI, "doctor"], {
      env: {
        ...process.env,
        ATHENA_HOME: casa,
        JAVA_HOME: jdkRoto,
        PATH: process.env.PATH,
      },
      encoding: "utf8",
    });
    expect(r.status).toBe(0);
    expect(r.stdout + r.stderr).toContain("JAVA_HOME inválido");
    expect(r.stdout + r.stderr).toContain("gradlew no usa el java del PATH");
    expect(r.stdout + r.stderr).not.toContain("JDK 21 para Android");
  });

  test("doctor avisa si el java 21 no trae javac", () => {
    const casa = temporal("doctor-jre");
    const jdk21 = temporal("jre21");
    mkdirSync(join(jdk21, "bin"), { recursive: true });
    const java = join(jdk21, "bin/java");
    writeFileSync(java, '#!/bin/sh\necho \'openjdk version "21.0.9" 2026-01-01\' >&2\n');
    chmodSync(java, 0o755);
    const r = spawnSync("bash", [CLI, "doctor"], {
      env: {
        ...process.env,
        ATHENA_HOME: casa,
        JAVA_HOME: jdk21,
        PATH: process.env.PATH,
      },
      encoding: "utf8",
    });
    expect(r.status).toBe(0);
    expect(r.stdout + r.stderr).toContain("no tiene javac");
  });

  test("restore rechaza enlaces simbólicos y duros", () => {
    const stage = temporal("symlink-stage");
    mkdirSync(join(stage, "uploads"), { recursive: true });
    symlinkSync("../fuera.txt", join(stage, "uploads/enlace"));
    const archivo = join(temporal("symlink-destino"), "enlace.tar.gz");
    const tar = spawnSync("tar", ["-czPf", archivo, "-C", stage, "uploads/enlace"], {
      encoding: "utf8",
    });
    expect(tar.status).toBe(0);

    const casa = temporal("symlink-victima");
    const r = correr(casa, "restore", archivo);
    expect(r.status).not.toBe(0);
    expect(r.stderr + r.stdout).toContain("ruta insegura");

    const stageDuro = temporal("hardlink-stage");
    mkdirSync(join(stageDuro, "uploads"), { recursive: true });
    const original = join(stageDuro, "uploads/original.txt");
    writeFileSync(original, "contenido");
    linkSync(original, join(stageDuro, "uploads/duro.txt"));
    const archivoDuro = join(temporal("hardlink-destino"), "duro.tar.gz");
    const tarDuro = spawnSync(
      "tar",
      ["-czPf", archivoDuro, "-C", stageDuro, "uploads/original.txt", "uploads/duro.txt"],
      { encoding: "utf8" }
    );
    expect(tarDuro.status).toBe(0);
    const casaDuro = temporal("hardlink-victima");
    const rDuro = correr(casaDuro, "restore", archivoDuro);
    expect(rDuro.status).not.toBe(0);
    expect(rDuro.stderr + rDuro.stdout).toContain("ruta insegura");
  });

  test("restore rechaza tipos especiales como FIFO", () => {
    const stage = temporal("fifo-stage");
    mkdirSync(join(stage, "uploads"), { recursive: true });
    const fifo = join(stage, "uploads/pipe");
    const mk = spawnSync("mkfifo", [fifo], { encoding: "utf8" });
    expect(mk.status).toBe(0);
    const archivo = join(temporal("fifo-destino"), "fifo.tar.gz");
    const tar = spawnSync("tar", ["-czPf", archivo, "-C", stage, "uploads/pipe"], {
      encoding: "utf8",
    });
    expect(tar.status).toBe(0);

    const casa = temporal("fifo-victima");
    const r = correr(casa, "restore", archivo);
    expect(r.status).not.toBe(0);
    expect(r.stderr + r.stdout).toContain("ruta insegura");
  });

  test("restore rechaza entradas que escapan de la casa", () => {
    const stage = temporal("tar-stage");
    const archivo = join(temporal("tar-destino"), "malo.tar.gz");
    const escapado = join(stage, "..", "escape.txt");
    writeFileSync(escapado, "fuera");
    const tar = spawnSync("tar", ["-czPf", archivo, "-C", stage, "../escape.txt"], {
      encoding: "utf8",
    });
    expect(tar.status).toBe(0);
    rmSync(escapado);

    const casa = temporal("victima");
    const r = correr(casa, "restore", archivo);
    expect(r.status).not.toBe(0);
    expect(r.stderr + r.stdout).toContain("ruta insegura");
    expect(existsSync(escapado)).toBe(false);
  });
});

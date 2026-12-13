import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Autostart XDG del CLI: «athena autostart on» deja un .desktop en
 * ~/.config/autostart que ejecuta «athena start» al entrar en el equipo;
 * «off» lo borra. Se prueba contra un HOME temporal: jamás se toca el real.
 */

const RAIZ = join(import.meta.dir, "..");
const CLI = join(RAIZ, "scripts/athena");

function entorno() {
  const home = mkdtempSync(join(tmpdir(), "athena-autostart-"));
  return {
    home,
    env: {
      ...process.env,
      HOME: home,
      XDG_CONFIG_HOME: join(home, ".config"),
      ATHENA_HOME: join(home, "casa"),
      APPIMAGE: "",
    },
    fichero: join(home, ".config/autostart/io.github.morino23.athena.desktop"),
  };
}

const correr = (env: NodeJS.ProcessEnv, ...args: string[]) =>
  spawnSync("bash", [CLI, ...args], { env, encoding: "utf8" });

describe("athena autostart", () => {
  test("on crea la entrada, status la ve y off la borra", () => {
    const { env, fichero } = entorno();

    const on = correr(env, "autostart", "on");
    expect(on.status).toBe(0);
    expect(existsSync(fichero)).toBe(true);
    const texto = readFileSync(fichero, "utf8");
    expect(texto).toContain("[Desktop Entry]");
    expect(texto).toContain(`Exec="${CLI}" start`);
    expect(texto).toContain("X-GNOME-Autostart-enabled=true");

    const activo = correr(env, "autostart", "status");
    expect(activo.stdout).toContain("Autostart: activado");

    const off = correr(env, "autostart", "off");
    expect(off.status).toBe(0);
    expect(existsSync(fichero)).toBe(false);

    const apagado = correr(env, "autostart", "status");
    expect(apagado.stdout).toContain("Autostart: apagado");
  });

  test("init activa el autostart por defecto; ATHENA_NO_AUTOSTART=1 lo salta", () => {
    const a = entorno();
    const init = correr(a.env, "init");
    expect(init.status).toBe(0);
    expect(init.stdout).toContain("Autostart: activado");
    expect(existsSync(a.fichero)).toBe(true);

    const b = entorno();
    const sin = correr({ ...b.env, ATHENA_NO_AUTOSTART: "1" }, "init");
    expect(sin.status).toBe(0);
    expect(sin.stdout).toContain("ATHENA_NO_AUTOSTART");
    expect(existsSync(b.fichero)).toBe(false);
  });

  test("dentro del AppImage el Exec apunta al .AppImage, no al montaje efímero", () => {
    const { home, fichero } = entorno();
    const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, ".config"), APPIMAGE: "/opt/Athena.AppImage" };
    const r = correr(env, "autostart", "on");
    expect(r.status).toBe(0);
    expect(readFileSync(fichero, "utf8")).toContain('Exec="/opt/Athena.AppImage" start');
  });
});

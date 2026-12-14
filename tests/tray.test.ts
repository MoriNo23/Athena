import { expect, test } from "bun:test";
import { accionMenu, construirLayout } from "../server/tray";

/**
 * Bandeja de sistema (SNI): el menú que lee el host (Plasma/KWin y
 * demás) es un DBusMenu. Aquí se clava su forma sin bus real: raíz con
 * Abrir / separador / Salir, y qué acción dispara cada id al pulsarlo.
 */

type Variante = { signature: string; value: unknown };
type Nodo = [number, Record<string, Variante>, Nodo[]];

test("el layout trae Abrir, separador y Salir con la revisión dada", () => {
  const [revision, raiz] = construirLayout(7, -1, []) as [number, Nodo];
  expect(revision).toBe(7);
  expect(raiz[0]).toBe(0);
  const hijos = raiz[2];
  expect(hijos.map((h) => h[0])).toEqual([1, 2, 3]);
  expect(hijos[0][1].label).toEqual({ signature: "s", value: "Abrir Athena" });
  expect(hijos[0][1].enabled).toEqual({ signature: "b", value: true });
  expect(hijos[1][1].type).toEqual({ signature: "s", value: "separator" });
  expect(hijos[2][1].label).toEqual({ signature: "s", value: "Salir" });
});

test("depth 0 no incluye los hijos (solo la raíz)", () => {
  const [, raiz] = construirLayout(1, 0, []) as [number, Nodo];
  expect(raiz[2]).toEqual([]);
});

test("propertyNames filtra las propiedades de cada ítem", () => {
  const [, raiz] = construirLayout(1, -1, ["label"]) as [number, Nodo];
  const hijo = raiz[2][0];
  expect(Object.keys(hijo[1])).toEqual(["label"]);
});

test("accionMenu: 1 abre, 3 sale, el resto no hace nada", () => {
  expect(accionMenu(1)).toBe("abrir");
  expect(accionMenu(2)).toBeNull();
  expect(accionMenu(3)).toBe("salir");
  expect(accionMenu(99)).toBeNull();
});

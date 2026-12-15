/** ¿El dispositivo tiene dedo en vez de ratón? En el WebView de Android, sí. */
export function punteroGrueso(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

/**
 * ¿La pantalla completa del navegador aporta algo aquí?
 *
 * En escritorio sí: `requestFullscreen()` esconde las barras del navegador y
 * el sistema (y deja el F11 del navegador como salida). Donde no significa
 * nada, el botón no se muestra (`esFullscreenUtil`).
 */
export function esFullscreenUtil(): boolean {
  if (typeof document === "undefined") return false;
  // Sin API no hay pantalla completa posible: el botón sería decorativo.
  if (typeof document.documentElement?.requestFullscreen !== "function") return false;
  return !punteroGrueso();
}

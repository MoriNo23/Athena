/**
 * Aviso del navegador (web/escritorio): la Notification API basta — sin
 * service worker ni permiso nuevo que recordar: el permiso ES el estado
 * (lo concede el navegador por origen y lo conserva). En el APK el WebView
 * normalmente no la trae → todo degrada a no-op silencioso.
 *
 * El texto al cargar vive aquí y no en i18n porque main.tsx dispara antes
 * de que exista proveedor de idioma; elige por navigator.language.
 */

export function browserNotifySupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export async function requestBrowserNotify(): Promise<boolean> {
  if (!browserNotifySupported()) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  try {
    return (await Notification.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

export function fireBrowserNotify(title: string, body: string): boolean {
  if (!browserNotifySupported() || Notification.permission !== "granted") return false;
  try {
    new Notification(title, { body });
    return true;
  } catch {
    return false;
  }
}

/** Al abrir la app: si el permiso ya estaba dado, una confirmación por carga. */
export function avisarServidorEncendido(): void {
  const lang = (typeof navigator !== "undefined" ? navigator.language : "").toLowerCase();
  const textos =
    lang.startsWith("en")
      ? { titulo: "Athena is running", cuerpo: "Your local library is responding." }
      : lang.startsWith("pt")
        ? { titulo: "Athena está ligada", cuerpo: "A tua biblioteca local já responde." }
        : { titulo: "Athena está encendida", cuerpo: "Tu biblioteca local ya responde." };
  fireBrowserNotify(textos.titulo, textos.cuerpo);
}

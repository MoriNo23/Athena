import { Capacitor } from "@capacitor/core";
import { nextReminderAt } from "@/core/reading";
import { useSettings } from "@/lib/settings";
import { translator } from "@/lib/i18n";

/**
 * Aviso de racha en Android: UN recordatorio local a la hora que elija
 * la usuaria, y solo si hay racha viva y hoy no se ha leído. El plugin
 * oficial programa alarmas del sistema (inexactas sin permiso exacto):
 * la app puede estar cerrada y el aviso salta igual.
 *
 * shortcut: leer hoy y cerrar la app desde el lector sin volver a la
 * biblioteca puede dejar el aviso ya programado en pie; al montar la
 * biblioteca siempre se reprograma o cancela. Subir a llamada tras
 * guardar sesión si en la práctica molesta.
 */

const REMINDER_ID = 20261212;

/** Hora que la tarjeta de la biblioteca propone; luego se cambia en ajustes */
export const DEFAULT_REMINDER_TIME = "20:00";

/**
 * ¿Mostrar la tarjeta «avísame» en la biblioteca? Solo donde el aviso
 * puede sonar de verdad: app nativa, racha viva, sin hora ya elegida
 * y sin haberla descartado. El permiso se pide al pulsar la tarjeta,
 * nunca por sorpresa al arrancar.
 */
export function shouldShowReminderPrompt(input: {
  native: boolean;
  streak: number;
  reminderTime: string | null;
  dismissed: boolean;
}): boolean {
  return input.native && input.streak > 0 && input.reminderTime === null && !input.dismissed;
}

// Descarte de la tarjeta: caché local a secas (no es ajuste de la casa);
// si se pierde, la tarjeta reaparece una vez y listo.
const PROMPT_DISMISSED_KEY = "athena:reminder-prompt-dismissed";

export function reminderPromptDismissed(): boolean {
  try {
    return localStorage.getItem(PROMPT_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissReminderPrompt(): void {
  try {
    localStorage.setItem(PROMPT_DISMISSED_KEY, "1");
  } catch {
    /* sin storage: la tarjeta volverá otro día, sin romper nada */
  }
}

// El proxy del plugin NUNCA debe devolverse desde una función async:
// `await` lo trata como thenable y Capacitor responde
// "LocalNotifications.then() is not implemented" (visto en logcat).
// Se envuelve en un objeto plano para que await nunca lo toque.
let pluginCache: Promise<{ LocalNotifications: typeof import("@capacitor/local-notifications").LocalNotifications }> | null =
  null;

function plugin() {
  pluginCache ??= import("@capacitor/local-notifications");
  return pluginCache;
}

/** ¿corre el APK? (en web/escritorio esta fase no programa nada) */
export function isStreakReminderNative(): boolean {
  return Capacitor.isNativePlatform();
}

/** Pide el permiso de notificaciones (Android 13+). false = no se puede avisar. */
export async function requestReminderPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const perm = await (await plugin()).LocalNotifications.requestPermissions();
    return perm.display === "granted";
  } catch {
    return false;
  }
}

/** Cancela nuestro aviso pendiente, si lo hay. */
export async function cancelStreakReminder(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const LN = (await plugin()).LocalNotifications;
    const pending = await LN.getPending();
    const ours = pending.notifications.filter((n) => n.id === REMINDER_ID);
    if (ours.length > 0) await LN.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
  } catch {
    /* un aviso caído jamás rompe la lectura */
  }
}

/**
 * Deja programado como mucho UN aviso: el próximo de la hora elegida
 * si la racha sigue viva y hoy no se leyó. Si ya se leyó hoy, cancela.
 */
export async function ensureStreakReminder(streak: number, readToday: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const state = useSettings.getState();
    const LN = (await plugin()).LocalNotifications;
    await cancelStreakReminder();
    const at = nextReminderAt({
      time: state.reading.streakReminderTime,
      streak,
      readToday,
      now: new Date(),
    });
    if (!at) return;
    const perm = await LN.checkPermissions();
    if (perm.display !== "granted") return;
    const t = translator(state.lang);
    await LN.schedule({
      notifications: [
        {
          id: REMINDER_ID,
          title: t("reminder.title"),
          body: t("reminder.body", { n: streak }),
          // isExactNotification:false a propósito: con el default (true) el
          // plugin abre la pantalla de «Alarmas y recordatorios» del sistema
          // y bloquea schedule() hasta que la usuaria responda ahí. Inexacto
          // basta para un aviso de tarde y no secuestra la app.
          isExactNotification: false,
          schedule: { at, allowWhileIdle: true },
        },
      ],
    });
  } catch {
    /* un aviso caído jamás rompe la lectura */
  }
}

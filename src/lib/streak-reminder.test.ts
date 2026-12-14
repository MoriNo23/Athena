import { expect, test } from "bun:test";
import { shouldShowReminderPrompt } from "@/lib/streak-reminder";

/**
 * La tarjeta «avísame» de la biblioteca: existe porque el permiso de
 * notificaciones solo se pedía desde un switch escondido en los ajustes
 * del lector, y la usuaria nunca llegaba a ver el diálogo del sistema.
 * Solo tiene sentido mostrarla donde el aviso puede sonar: app nativa,
 * con racha viva, sin hora ya elegida y sin descartarla antes.
 */

const base = { native: true, streak: 3, reminderTime: null, dismissed: false };

test("muestra el aviso en nativo con racha viva y sin hora elegida", () => {
  expect(shouldShowReminderPrompt(base)).toBe(true);
});

test("no en web/escritorio: ahí el aviso nativo no existe", () => {
  expect(shouldShowReminderPrompt({ ...base, native: false })).toBe(false);
});

test("sin racha viva no hay nada que proteger todavía", () => {
  expect(shouldShowReminderPrompt({ ...base, streak: 0 })).toBe(false);
});

test("si ya hay hora elegida, la tarjeta sobra", () => {
  expect(shouldShowReminderPrompt({ ...base, reminderTime: "20:00" })).toBe(false);
});

test("descartada una vez, no vuelve a molestar", () => {
  expect(shouldShowReminderPrompt({ ...base, dismissed: true })).toBe(false);
});

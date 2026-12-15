import { Capacitor } from "@capacitor/core";
import type { LocalNotificationSchema } from "@capacitor/local-notifications";
import { isBookFinished } from "@/core/reading";
import { useSettings } from "@/lib/settings";
import { translator } from "@/lib/i18n";

/**
 * Local reading notifications on Android (Capacitor APK):
 *
 * 1. Daily reminder chosen by the user, asked once on first run.
 * 2. Automatic daily progress follow-up for the books currently being read.
 *    It does not ask for a time: it follows the OS notification permission.
 *
 * Both use repeating daily schedules (schedule.on) so they keep firing even
 * when the app has not been opened for a day. Everything fails silently: a
 * notification problem must never break reading.
 */

const REMINDER_ID = 20261212;
const FOLLOW_UP_ID = 20261213;
const CHANNEL_ID = "athena_reading";

type LocalNotificationsApi = (typeof import("@capacitor/local-notifications"))["LocalNotifications"];

/** Time proposed in the first-run setup; later editable in settings. */
export const DEFAULT_REMINDER_TIME = "20:00";

/** Midday check-in for books in progress; chosen by the house, not asked. */
export const FOLLOW_UP_TIME = "13:00";

export interface NotificationBook {
  title: string;
  currentPage: number;
  totalPages: number;
  finishedAt?: string | null;
  badge?: unknown;
  lastReadAt?: string | null;
}

/**
 * Show the first-run reminder dialog only where local notifications can
 * actually fire: native shell, no time chosen yet, not skipped before.
 * It no longer waits for a live streak: the first-run question belongs to
 * day one, not day three.
 */
export function shouldShowReminderPrompt(input: {
  native: boolean;
  reminderTime: string | null;
  dismissed: boolean;
}): boolean {
  return input.native && input.reminderTime === null && !input.dismissed;
}

// Simple local cache for "handled once"; it is not a synced setting.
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
    /* No storage: the dialog may reappear once, without breaking anything. */
  }
}

// The Capacitor plugin proxy must never be returned directly from an async
// function: await treats it as a thenable and Capacitor throws
// "LocalNotifications.then() is not implemented". Keep it as a plain object.
let pluginCache: Promise<{ LocalNotifications: typeof import("@capacitor/local-notifications").LocalNotifications }> | null =
  null;

function plugin() {
  pluginCache ??= import("@capacitor/local-notifications");
  return pluginCache;
}

/** Does the APK shell exist here? Web/desktop schedules nothing yet. */
export function isStreakReminderNative(): boolean {
  return Capacitor.isNativePlatform();
}

/** Ask for notification permission (Android 13+). false = cannot notify. */
export async function requestReminderPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const perm = await (await plugin()).LocalNotifications.requestPermissions();
    return perm.display === "granted";
  } catch {
    return false;
  }
}

async function ensureChannel(
  LN: LocalNotificationsApi,
  t: (key: string, vars?: Record<string, string | number>) => string
): Promise<void> {
  try {
    await LN.createChannel({
      id: CHANNEL_ID,
      name: t("notif.channelName"),
      description: t("notif.channelDesc"),
      importance: 3,
      vibration: true,
    });
  } catch {
    /* Channel creation is best-effort; the default channel still works. */
  }
}

async function cancelOurNotifications(
  LN: LocalNotificationsApi
): Promise<void> {
  const pending = await LN.getPending();
  const ours = pending.notifications.filter((n) => n.id === REMINDER_ID || n.id === FOLLOW_UP_ID);
  if (ours.length > 0) await LN.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
}

/** Cancel only the streak/reading reminder chosen by the user. */
export async function cancelStreakReminder(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const LN = (await plugin()).LocalNotifications;
    const pending = await LN.getPending();
    const ours = pending.notifications.filter((n) => n.id === REMINDER_ID);
    if (ours.length > 0) await LN.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
  } catch {
    /* A failed cancel never breaks reading. */
  }
}

/** Avoid scheduling the automatic follow-up at the exact same minute. */
export function followUpTimeFor(reminderTime: string | null): string {
  return reminderTime === FOLLOW_UP_TIME ? "11:00" : FOLLOW_UP_TIME;
}

function validTime(time: string | null): time is string {
  if (!time) return false;
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!m) return false;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59;
}

function scheduleOn(time: string): { on: { hour: number; minute: number }; allowWhileIdle: boolean } {
  const [hour, minute] = time.split(":").map(Number);
  return { on: { hour, minute }, allowWhileIdle: true };
}

function shortTitle(title: string, max = 34): string {
  const clean = title.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function bookPct(book: NotificationBook): number {
  if (book.totalPages <= 0) return 0;
  if (book.currentPage >= book.totalPages) return 100;
  return Math.max(0, Math.round(((book.currentPage - 1) / book.totalPages) * 100));
}

/** Books in progress: started (or read before) and not finished. */
export function activeBooksForFollowUp(books: NotificationBook[]): NotificationBook[] {
  return books
    .filter((b) => b.totalPages > 0 && !isBookFinished(b) && (b.currentPage > 1 || Boolean(b.lastReadAt)))
    .sort(
      (a, b) =>
        (b.lastReadAt ?? "").localeCompare(a.lastReadAt ?? "") ||
        b.currentPage - a.currentPage ||
        a.title.localeCompare(b.title)
    );
}

/** Build the daily follow-up copy for the books being read, or null if none. */
export function buildBookFollowUp(
  books: NotificationBook[],
  t: (key: string, vars?: Record<string, string | number>) => string
): { title: string; body: string } | null {
  const active = activeBooksForFollowUp(books);
  if (active.length === 0) return null;

  if (active.length === 1) {
    const b = active[0];
    const left = Math.max(0, b.totalPages - b.currentPage);
    return {
      title: t("followup.titleOne", { title: shortTitle(b.title, 40) }),
      body: t("followup.bodyOne", { pct: bookPct(b), left }),
    };
  }

  const shown = active.slice(0, 2).map((b) => `${shortTitle(b.title)} · ${bookPct(b)}%`);
  const extra = active.length - 2;
  const summary = extra > 0 ? `${shown.join(" · ")} · ${t("followup.extra", { n: extra })}` : shown.join(" · ");
  return { title: t("followup.titleMany"), body: summary };
}

function dailyReminderContent(
  streak: number,
  t: (key: string, vars?: Record<string, string | number>) => string
): { title: string; body: string } {
  if (streak > 0) {
    return { title: t("reminder.title"), body: t("reminder.body", { n: streak }) };
  }
  return { title: t("reminder.startTitle"), body: t("reminder.startBody") };
}

/**
 * Reconcile both local schedules with the current state. Called on library
 * load, after onboarding and whenever the reminder time/language changes.
 */
export async function syncReadingNotifications(args: {
  streak: number;
  books: NotificationBook[];
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const LN = (await plugin()).LocalNotifications;
    await cancelOurNotifications(LN);
    const perm = await LN.checkPermissions();
    if (perm.display !== "granted") return;

    const state = useSettings.getState();
    const t = translator(state.lang);
    await ensureChannel(LN, t);

    const notifications: LocalNotificationSchema[] = [];
    const reminderTime = state.reading.streakReminderTime;

    if (validTime(reminderTime)) {
      const content = dailyReminderContent(args.streak, t);
      notifications.push({
        id: REMINDER_ID,
        channelId: CHANNEL_ID,
        title: content.title,
        body: content.body,
        isExactNotification: false,
        schedule: scheduleOn(reminderTime),
      });
    }

    const followUp = buildBookFollowUp(args.books, t);
    if (followUp) {
      notifications.push({
        id: FOLLOW_UP_ID,
        channelId: CHANNEL_ID,
        title: followUp.title,
        body: followUp.body,
        isExactNotification: false,
        schedule: scheduleOn(followUpTimeFor(reminderTime)),
      });
    }

    if (notifications.length > 0) await LN.schedule({ notifications });
  } catch {
    /* A failed schedule never breaks reading. */
  }
}

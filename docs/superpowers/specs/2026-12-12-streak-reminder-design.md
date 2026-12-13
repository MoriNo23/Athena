# Streak reminder, calendar and rescoldos — design

Date: 2026-12-12. Branch: `feat/streak-reminder`. User decisions (chat,
2026-12-12): mobile block first; the currency is called **rescoldo**;
the Android reminder fires at a **time the user specifies**; earn/spend
mechanics and calendar placement as proposed here.

## Intent

Close the daily-return loop on Android: see the streak as a calendar,
get nudged before the streak dies, and survive one missed day with a
rescoldo (ember) instead of losing everything.

## Goals

1. **Rescoldos (streak freezes)** earned and spent automatically.
2. **Streak calendar**: current-month grid in the library, Duolingo-style.
3. **Android local notification** at a user-chosen time when today is
   unread and the streak is alive. Tapping it opens the app.

## Non-goals (later phases, already agreed)

- Desktop: browser notification on server start, autostart at boot,
  system tray. General UI/UX and style pass.

## Approaches considered

- Notification: official Capacitor Local Notifications plugin (chosen)
  vs own native plugin (too much code for one daily alarm) vs web
  Notification API (never fires with the app closed — rejected).
- Rescoldos: derived purely from reading sessions in `src/core`
  (chosen: no new storage, server and offline engine agree by
  construction) vs a counter in settings (drifts when history is
  edited, needs sync mirroring).
- Calendar: current month under the habits strip (chosen: visible
  without tapping) vs behind the streak card vs 12-week heatmap.

## Rescoldo rules (pure core logic, `src/core/reading.ts`)

Walk the day map chronologically from the earliest read day to today:

- Read day (present in the map): streak +1. Reaching a multiple of 7
  (7, 14, 21…) grants +1 rescoldo, capped at 2 held.
- Missed past day: if balance > 0, spend 1; the day is marked
  *frozen* and the streak continues. With 0 balance the streak resets
  to 0 (balance unchanged).
- Today unread: nothing spent yet; the streak still counts through
  yesterday (existing `computeStreak` semantics).
- Deleting history recomputes everything from what remains — no
  stored counter to desync.

New API: `computeStreakState(dayMap, today?)` returning
`{ streak, rescoldos, frozenDays: Set<string>, readDays }`.
`computeStreak` stays for compatibility; hooks/UI move to the new
state. The reader header keeps showing the effective streak.

## Calendar UI

`src/components/library/StreakCalendar.tsx`, rendered under the habits
strip in `LibraryView`. Current month only (no month navigation in
v1), week starting on Monday. Cell states: future (muted), read
(filled flame), frozen/rescoldo day (ember), missed (faint), today
(ring). Header shows streak count and held rescoldos with a legend
line. All copy via i18n (es/en/pt new keys).

## Android reminder

- New dependency: `@capacitor/local-notifications` (justified in the
  PR: the maintained way to schedule local notifications in Capacitor;
  Athena is offline-first, no push server).
- New setting `streakReminderTime: string | null` ("HH:MM", default
  null = off), mirrored in `src/core/config-file.ts` (defaults +
  help text), the settings store, and the offline engine defaults in
  `public/athena-offline.js` (same PR, per house rules).
- Settings UI: time picker (`<input type="time">`) plus enable toggle.
  Enabling on native Android requests the notification permission;
  denial keeps the reminder off with a toast.
- Scheduling (`src/lib/streak-reminder.ts`): on library mount and after
  a reading session is saved — if native, time set, permission
  granted, today unread and effective streak > 0, schedule one
  notification for the next occurrence of the chosen time (today if
  still ahead, else tomorrow) and cancel any other pending reminder.
  If today is already read, nothing is scheduled for today.
  The scheduling *decision* is a pure function in core so it is
  testable without a device.
- Copy (i18n): title/body in es/en/pt, e.g. "Lee hoy para mantener tu
  racha de {n} días". Inexact alarms are acceptable in v1 (Android may
  drift by minutes under battery saver).

## Tests

- `src/core/reading.test.ts`: earn at 7, cap at 2, spend bridges one
  missed day, two missed days spend two or break, today-unread spends
  nothing, frozen set contents, history deletion recompute.
- Reminder decision function: schedule/cancel cases with fixed clocks.
- Offline-engine test only if the new setting changes engine behavior
  (defaults mirror).
- Gates: `bunx tsc --noEmit`, `bun run lint`, `bun test`.

## Verification

- APK built and smoked on the emulator: calendar renders, permission
  prompt appears when enabling, a reminder set a couple of minutes
  ahead fires and opens the app, reading today cancels it.
- Version bump 2.1.22 → 2.1.23 (patch: user-visible feature) in the
  same PR, per house rule.

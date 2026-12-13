# Streak Reminder, Calendar and Rescoldos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Android streak reminder at a user-chosen time, a Duolingo-style streak calendar, and rescoldos (embers) that bridge missed days.

**Architecture:** Pure streak math in `src/core/reading.ts` derived from session day maps (no new storage). The reminder setting lives in `ReadingSettings` and is mirrored through config-file and the offline engine. Native scheduling is a thin glue module over `@capacitor/local-notifications`, driven by a pure decision function in core.

**Tech Stack:** TypeScript strict, Bun tests, React + Tailwind/shadcn, Capacitor 8 / `@capacitor/local-notifications`, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-12-streak-reminder-design.md`

## Global Constraints

- Code, comments, tests, commits: English. UI copy: i18n es/en/pt.
- Version bump 2.1.22 → 2.1.23 in this change (patch, same PR).
- Any `server/api.ts` contract change mirrors `public/athena-offline.js` + `tests/offline-engine.test.ts` in the same PR. No DB schema change.
- New dependency `@capacitor/local-notifications` justified in the PR body (maintained official plugin; offline-first, no push server).
- No inline style objects. Gates: `bunx tsc --noEmit`, `bun run lint`, `bun test`.

## Review Focus

- Today unread must never spend a rescoldo or break the streak before the day ends — pin with a test.
- Empty/deleted history recomputes to streak 0 / 0 rescoldos (derived state, no stored counter) — pin with a test.
- Android permission denied: reminder stays off, settings toggle reverts with a toast, no crash — pin in glue behavior.
- The new setting must survive PUT/GET round-trips on server and offline engine (unknown fields are stripped by sanitizers) — pin with tests on both.
- Reading today then closing the app from the reader (without returning to the library) may leave a stale reminder for v1 — accepted shortcut, documented in code; library mount always reschedules/cancels correctly.

---

### Task 1: Core streak state + reminder decision

**Files:**
- Modify: `src/core/reading.ts` (after `computeStreak`, keep it untouched)
- Test: `src/core/reading.test.ts`

**Interfaces:**
- Produces: `export interface StreakState { streak: number; rescoldos: number; frozenDays: Set<string>; readDays: Set<string> }`
- Produces: `computeStreakState(dayMap: Map<string, { pages: number; minutes: number }>, today?: Date): StreakState`
- Produces: `nextReminderAt(args: { time: string | null; streak: number; readToday: boolean; now: Date }): Date | null` — null unless valid `HH:MM`, `streak > 0`, `!readToday`; else today at that time if ahead of `now`, else tomorrow.

Rules for `computeStreakState`: walk each calendar day from the earliest key to `today` (local dates via `dayKey`). Read day: `streak++`; at multiples of 7 grant +1 rescoldo capped at 2. Missed past day: spend 1 if held (mark frozen, streak continues), else `streak = 0`. Today unread: skip (no spend, no reset). `readDays` = keys with an entry.

- [ ] **Step 1: Write failing tests** in `reading.test.ts`: earn at 7 read days (balance 1); cap 2 at 21 days; one missed day after earning spends 1, marks frozen, streak continues; two missed days with 1 held breaks streak to the count after the break; missed day with 0 held resets; today unread spends nothing; empty map → all zeros. Plus `nextReminderAt`: null cases (no time, bad time `"25:00"`, streak 0, readToday), today-ahead, tomorrow fallback.
- [ ] **Step 2: Run** `bun test src/core/reading.test.ts` — expect FAIL (functions missing).
- [ ] **Step 3: Implement** both functions in `src/core/reading.ts`.
- [ ] **Step 4: Run** the test file — expect PASS.
- [ ] **Step 5: Commit** `feat: derive rescoldos and streak state from reading history`.

### Task 2: `streakReminderTime` setting, end to end

**Files:**
- Modify: `src/core/types.ts` — `ReadingSettings.streakReminderTime: string | null` ("HH:MM" or null).
- Modify: `src/lib/settings.ts` — default `null` in `reading:`; bump persist `version: 19 → 20`; in `migrateSettings` the merged `reading` already fills defaults, then normalize invalid values to null.
- Modify: `src/core/config-file.ts` — `DEFAULT_SETTINGS.reading.streakReminderTime: null`; sanitize with a `horaIn(v)` helper (`/^([01]\d|2[0-3]):[0-5]\d$/` else null); extend `reading` `_doc` text.
- Modify: `public/athena-offline.js` — default null; in `leerAjustes` normalize `reading.streakReminderTime` after the shallow merge (same regex, else null).
- Test: `src/core/config-file.test.ts` (valid kept, invalid → null, missing → null), `src/lib/settings.test.ts` migrate case if a pattern exists, `tests/offline-engine.test.ts` PUT/GET round-trip.

- [ ] **Step 1: Write failing tests** for config-file sanitize + offline round-trip.
- [ ] **Step 2: Run** targeted tests — expect FAIL.
- [ ] **Step 3: Implement** the four edits above.
- [ ] **Step 4: Run** targeted tests + `bunx tsc --noEmit` — expect PASS.
- [ ] **Step 5: Commit** `feat: add streak reminder time setting`.

### Task 3: i18n keys (es/en/pt)

**Files:**
- Modify: `src/lib/i18n/es.ts`, `en.ts`, `pt.ts` (same key set in all three; check how the type enforces parity)

Keys: `config.reminderTitle`, `config.reminderTime`, `config.reminderEnable`, `config.reminderHint`, `config.reminderDenied`, `config.reminderNativeOnly`, `lib.rescoldos` (with `{n}`), `streak.read`, `streak.frozen`, `streak.missed`, `reminder.title`, `reminder.body` (with `{n}`).

Es copy: reminder.body = "Lee hoy para mantener tu racha de {n} días"; lib.rescoldos = "{n} rescoldos"; streak.frozen = "Día salvado por un rescoldo".

- [ ] **Step 1: Add keys** to the three files next to neighboring `config.*` / `lib.*` keys.
- [ ] **Step 2: Run** `bunx tsc --noEmit` (parity errors surface here).
- [ ] **Step 3: Commit** `feat: add streak reminder and calendar copy`.

### Task 4: Streak calendar component + library wiring

**Files:**
- Create: `src/components/library/StreakCalendar.tsx`
- Modify: `src/hooks/use-library-books.ts` — `stats` gains `streakState: StreakState` and `readToday: boolean` (existing fields kept).
- Modify: `src/components/library/LibraryView.tsx` — render `<StreakCalendar>` between the habits strip and `BadgeShelf`; streak `StatCard` uses `stats.streakState.streak`.
- Modify: `src/hooks/use-reading-session.ts:196` — `streak: computeStreakState(dayMap).streak` (reader header shows effective streak).
- Test: `src/components/library/StreakCalendar.test.tsx` (follow `BookCard.test.tsx` patterns).

Component: current month grid, Monday-first; weekday labels via `Intl.DateTimeFormat` narrow from the active lang. Cell states: future muted; read = filled primary with `Flame`; frozen = ember style with `FlameKindling`; missed past = faint dot; today = ring. Header: streak count + rescoldo balance (`FlameKindling` + `lib.rescoldos`); legend line with `streak.read/frozen/missed`. Props: `{ state: StreakState; today: Date }`. `data-testid="streak-calendar"`, frozen cells `data-frozen="true"`.

- [ ] **Step 1: Write failing component test**: fixed today, state with one frozen day → calendar renders, exactly one `[data-frozen="true"]`, rescoldo count text present.
- [ ] **Step 2: Run** it — expect FAIL.
- [ ] **Step 3: Implement** component + wiring above.
- [ ] **Step 4: Run** test + `bunx tsc --noEmit` — expect PASS.
- [ ] **Step 5: Commit** `feat: add streak calendar with rescoldo days`.

### Task 5: Android reminder glue + settings UI

**Files:**
- Create: `src/lib/streak-reminder.ts`
- Modify: `src/components/reader/ConfigPanel.tsx` — in the Hábito section after dailyGoal: reminder block (native only gating), time input + switch.
- Modify: `src/components/library/LibraryView.tsx` — `useEffect` on `[stats.streak, stats.readToday]` calling `ensureStreakReminder` (no-op on web via native check inside glue).
- Test: `src/lib/streak-reminder.test.ts` for the pure parts if any (decision already tested in Task 1; glue itself is device-verified in Task 6).

Glue (`src/lib/streak-reminder.ts`):
- `const REMINDER_ID = 20261212;`
- `export async function ensureStreakReminder(streak: number, readToday: boolean): Promise<void>` — returns early unless `Capacitor.isNativePlatform()`; reads `useSettings.getState().reading.streakReminderTime`; `checkPermissions()`; cancel pending with our id; `at = nextReminderAt(...)`; if at, `schedule({ notifications: [{ id: REMINDER_ID, title, body, schedule: { at, allowWhileIdle: true } }] })` with title/body from `t` — note: glue has no hook access, so accept `{ title, body }` strings as parameters computed by the caller, or read lang from the store and pick strings directly. Implementer picks the store-read variant (fewer call-site changes). Whole body in try/catch (swallow: a failed reminder must never break reading).
- `export async function requestReminderPermission(): Promise<boolean>` — native check + `requestPermissions()`, returns `display === "granted"`.
- Lazy `await import("@capacitor/local-notifications")` inside functions so web builds/tests never load it.
- Shortcut comment: reader-close staleness (see Review Focus) — upgrade when scheduling also runs after session save.

ConfigPanel block: local draft time state (`useState` init from setting ?? `"20:00"`); switch checked = setting != null. On enable: `requestReminderPermission()` → denied: toast `config.reminderDenied`, stay off; granted: `setReading({ streakReminderTime: draft })`, then fetch `/api/books`, compute state, call `ensureStreakReminder`. On disable: `setReading({ streakReminderTime: null })` + cancel via glue export `cancelStreakReminder()`. On web: render `config.reminderNativeOnly` hint instead of controls.

- [ ] **Step 1: Implement** glue module.
- [ ] **Step 2: Implement** ConfigPanel block + LibraryView effect.
- [ ] **Step 3: Run** `bunx tsc --noEmit` + `bun run lint` — expect clean.
- [ ] **Step 4: Commit** `feat: schedule the streak reminder on Android`.

### Task 6: Dependency, APK sync, version bump, device smoke

**Files:**
- Modify: `package.json` + `bun.lock` (`bun add @capacitor/local-notifications`), `package.json` version `2.1.23`.
- Generated: `android/` via `bun run apk:sync`.

- [ ] **Step 1:** `bun add @capacitor/local-notifications` and `bun run apk:sync`; verify `POST_NOTIFICATIONS` lands in the merged manifest (`grep -r POST_NOTIFICATIONS android/app/build` or aapt on the built APK).
- [ ] **Step 2:** Full gates: `bunx tsc --noEmit`, `bun run lint`, `bun test`.
- [ ] **Step 3:** Build release APK; emulator smoke: seed a streak (read today), enable reminder at now+2min in settings, confirm permission prompt, notification fires, tap opens app; read today → relaunch library → pending cancelled (`getPending` empty via CDP eval or dumpsys).
- [ ] **Step 4: Commit** `feat: wire streak reminder into the Android build` (version bump included).

## Self-review

- Spec coverage: rescoldo rules → Task 1; calendar → Task 4; time-chosen-by-user reminder → Tasks 2+5; permission flow → Task 5; offline mirror → Task 2; tests/gates/bump/smoke → Task 6. Desktop and UI/UX pass are explicitly phase 2/3 in the spec.
- No step carries a code body the tests already determine; signatures are pinned in Interfaces blocks.
- Type consistency: `StreakState`, `computeStreakState`, `nextReminderAt`, `ensureStreakReminder(streak, readToday, {title, body})`-or-store variant decided in Task 5 without changing call sites' shapes.

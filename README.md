<div align="center">

<img src="public/brand/athena-wordmark.svg" alt="ATHENA" height="120" />

### Finish your books.

A local-first reading app with a progress rail, streaks, honest ETAs
and a teleprompter that carries your eyes with a fixed focus band.
Your library never leaves your machine.

React 19 · Vite · Express · SQLite (zero-config) · PDF.js · Tesseract OCR
· Kotlin · Jetpack Compose · ML Kit

[![CI](https://github.com/MoriNo23/Athena/actions/workflows/ci.yml/badge.svg)](https://github.com/MoriNo23/Athena/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/MoriNo23/Athena?display_name=tag&sort=semver)](https://github.com/MoriNo23/Athena/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

[![Android APK](https://img.shields.io/badge/Get_the-Android_APK-3ddc84?logo=android&logoColor=white)](https://github.com/MoriNo23/Athena/releases)
[![Linux .deb / .AppImage / tar.gz](https://img.shields.io/badge/Get-Linux_package-yellow?logo=linux)](https://github.com/MoriNo23/Athena/releases)

</div>

---

## The library that wants you back

Every book sits on a **rail**: a segmented progress track with named
milestones, a reading streak, and an honest *“last page on March 4”* ETA.
Cross a milestone and Athena throws confetti — then asks you to come back
tomorrow. That's the whole product: one more page, today.

| Your library at night — *egean* blue | The same shelf by day — *marble* morning |
|:---:|:---:|
| ![Library in dark mode with progress rails and finish ETAs](.github/assets/library-dark.png) | ![Library in light mode with reading badges](.github/assets/library-light.png) |

## Two ways to read

**The reader** treats PDFs and EPUBs the same: clean pagination
(~320 words per virtual page), three reading fonts, zoom presets, and an
immersion mode where the interface fades away until you touch it again.

**The teleprompter** turns any page into one continuous stream that flows
toward a fixed focus band: letters light one by one with a gradient and the
text moves to meet your eyes, while headings rise and fade in at their own
pace.
Prefer a moving marker? An optional underline sweep follows the word
instead. Tune the speed and type size, rewind with `←`, and let the
camera do the scrolling — it yields the instant you scroll yourself.
Reading becomes a film.

| The reader — serif, quiet, in control | The teleprompter — flowing into a fixed focus band |
|:---:|:---:|
| ![Reader in dark immersion mode](.github/assets/reader-dark.png) | ![Teleprompter stream with focus markers at the edges and the active word lit](.github/assets/teleprompter.png) |

| Every shortcut, one panel away | The reader toolbar in marble morning |
|:---:|:---:|
| ![Keyboard shortcuts panel](.github/assets/shortcuts.png) | ![Reader toolbar with page counter and font picker](.github/assets/reader-light.png) |

## What you get

- **Rail + streak + honest ETA** under every book — progress you can *see*,
  not a bare percentage. Confetti at every milestone.
- **EPUB & PDF**, paginated identically. **OCR for scanned PDFs** runs
  on your device — Tesseract in the browser on desktop, ML Kit on Android —
  and nothing is uploaded anywhere.
- **Teleprompter mode** — fixed focus band (optional underline sweep),
  headings at their own cadence, manual rewind.
- **Literature tools** — X-ray, outline, dictionary, natural pauses,
  argument skeleton, locked notes, dual-read.
- **ES / EN / PT** — the whole interface switches, including dates.
- **Shortcuts & gestures** — a shortcuts panel in the library and reader
  menus on desktop.
- **Native Android app** — a Kotlin/Compose reader in your pocket with its own
  library, OCR, teleprompter, streaks, badges and daily reminders, plus a
  **home copy** to pull/push your library from your own server over the LAN,
  with automatic progress sync every minute while connected. It checks GitHub releases every time it opens or returns to the
  foreground and offers the signed APK update inside the app; **About** shows
  the installed version, creator and project link.
  Daily reading sessions feed the streak, daily page goal and reading-time
  stats, and reaching the daily goal shows a one-time celebration card.
- **Zero config** — the database is SQLite built into the runtime: it is
  created on first run. No `.env`, no migrations, no accounts and no telemetry
  by default. Optional opt-in usage telemetry stays on your own Athena server
  and never includes book titles, text or file paths.

## Install

**Desktop — from source (2 commands):**

```bash
git clone https://github.com/MoriNo23/Athena.git && cd Athena
bun install && bun run dev     # → http://localhost:3000
```

Drop a PDF or EPUB on the library and start reading. Books live outside
the code, in `~/.local/share/athena` (override with `ATHENA_HOME`); each
book can weigh up to 200 MB. Internet is only needed for the install and
the first OCR language download.

**Debian / Ubuntu:**

```bash
sudo apt install ./athena_<version>_amd64.deb
athena start                   # → http://localhost:3000   (athena start --lan for LAN)
```

**Autostart at login (Linux):** `athena autostart on` (on by default after
`athena init`; `ATHENA_NO_AUTOSTART=1 athena init` to skip). The server pops
a desktop notification when it comes up (`notify-send`; `ATHENA_NOTIFICAR=0`
to silence) and the browser can warn you too — Settings → your habit →
*Test browser notification*.

**Other Linux:** grab `Athena-<version>-x86_64.AppImage` from
[releases](https://github.com/MoriNo23/Athena/releases) — one file with
Node inside, `chmod +x` and run (your library lives in
`~/.local/share/athena`, never inside the image). Prefer a tarball?
`Athena-<version>-linux-x64.tar.gz` unpacks and follows
`COMO-ARRANCAR.txt`.

**Android:** grab `Athena-v<version>.apk` from
[releases](https://github.com/MoriNo23/Athena/releases) — each release is
published manually from a new version tag with its signed APK and Linux
packages.
The APK is the native Kotlin/Compose app; reading, OCR, teleprompter,
stats and reminders work fully offline. On each launch or return to the app
it checks GitHub for a newer release and offers to download and install the
signed APK; you can also check manually in Settings → Updates, and inspect the
installed version and creator in Settings → About. **Coming from the old Capacitor
APK?** Sync that app to your desktop server first, then open the new app and
use **Copia de la casa → Traer** (or the shortcut on the empty library) to
download your books and progress. The release is signed with the same key and
`applicationId`, so it installs over the previous app. The optional password
lock is only for LAN mode (`ATHENA_PASSWORD` in the shell — never a config
file).

## Under the hood

The desktop app is one Vite SPA served by one Express process that also hosts
the API — a single port, a single `bun run build`. The schema lives inside
`src/lib/db.ts` and the database boots itself: no ORM, no generated client,
no migration step — libraries from older builds keep working. The Android app
lives in `android-native/` (Kotlin 2.2, Compose Material 3, SQLite without ORM,
ML Kit text recognition) and syncs with the desktop through the optional
**Copia de la casa** API.

```bash
bun run dev          # develop: web on 3000 + API on 3001
bun run build        # production: dist/ + server-dist/server.cjs
bun run start        # serve web + API from one port (Node ≥ 23.4)
bun run athena       # project CLI: init · start · doctor · backup · restore · bundle · home
bun run apk:test     # Android native JVM tests (JDK 21 + Android SDK 36)
bun run apk:debug    # debug APK in android-native/app/build/outputs/apk/debug/
bun run apk:release  # signed release APK (uses CI signing secrets)
```

Backups are consistent SQLite snapshots. Restore only writes into an empty
Athena home:

```bash
bun run athena backup /path/to/backups
ATHENA_HOME=/path/to/new-home bun run athena restore /path/to/backups/athena-backup-<date>.tar.gz
```

[MIT](LICENSE) — clone it, modify it, self-host it. Your library stays yours.

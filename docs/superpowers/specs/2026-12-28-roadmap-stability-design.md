# Athena stability roadmap

## Intent

Make Athena boringly reliable before adding new reading features. The owner
approved the 2026-12-28 roadmap and asked agents to execute the parts that can
be implemented and verified in the repository.

## Scope

- Make `athena backup` produce one consistent SQLite snapshot and add a safe
  `athena restore` path tested against a fresh home.
- Prevent automatic Android sync from overwriting desktop progress changed
  after the phone took its server snapshot.
- Stop publishing mutable releases on every push to `main`: publish only on
  explicit dispatch, with an immutable tag and artifacts.
- Correct active instructions that still point to the retired Capacitor
  engine and manual-only sync, and make the doctor report the JDK 21
  requirement used by the native build.
- Exercise the teleprompter resume path on the connected Android device when
  possible. Real external-reader validation remains an owner task.

## Decisions

- Backup uses SQLite `VACUUM INTO` through the runtime's built-in SQLite, so a
  live WAL database is copied consistently without extra dependencies.
- Restore refuses to overwrite an existing library. Restoring into an empty
  `ATHENA_HOME` is the supported path.
- Manual Android push keeps its sender-wins behavior. Automatic sync sends
  the server stamp it based its decision on; the server applies the write only
  if that stamp still matches, otherwise it returns 409 and the phone pulls
  the newer state.
- Release tags and assets are immutable. A repeated version fails instead of
  moving the tag or replacing files.
- Code PRs still bump the patch version so a later manual release always has
  a unique version.

## Non-goals

- No new product features, dependencies, accounts, cloud sync or AI.
- No broad refactor of `server/api.ts` or the reader.
- No claim that physical-device behavior or external-reader validation is
  complete unless it was actually performed.

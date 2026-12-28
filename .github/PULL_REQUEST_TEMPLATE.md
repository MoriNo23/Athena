## What this PR does

<!-- 1-3 lines. Link the issue if there is one. -->

## How to test it

<!-- Concrete steps: commands, pages, expected results. -->

## Evidence

<!-- Numbers, screenshots or measurements — not adjectives. Required when
reading UI changes: desktop + APK. Delete this section only for docs/tooling. -->

## Checklist

- [ ] `bunx tsc --noEmit` passes
- [ ] `bun run lint` passes
- [ ] `bun test` passes
- [ ] If `src/lib/db.ts` schema changed → its tests (including on-disk format) updated
- [ ] If a sync route in `server/api.ts` changed → `android-native/.../data/ServerSync.kt`
      and its tests updated with the same contract
- [ ] If reading UI changed → smoke-tested in the APK (not only desktop browser)
- [ ] Keeps the product contract: local-first, no cloud, no accounts, telemetry off by default

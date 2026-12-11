# Learnings for agents working on wm5e-auto-masteries

One line each: what happens, what to do, date, how checked. Shared usedtp facts (CI, test kit, logger API, v14 sockets and queries) are in usedtp-logger docs/LEARNINGS.md; read that first.

## CI and tests
- CI is the shared usedtp workflow, pinned by SHA in .github/workflows/check.yml (both the `uses` SHA and `ci-ref`); the required status check is named "check / check". `npm install` once before `npm test`. (2026-12-11)
- `npm test` runs every tests/*.test.mjs with `node --test`, each file in its own process, so a new test file needs no package.json edit and one failing file no longer hides the rest. (2026-12-11)
- Engine tests use tests/helpers/world.mjs: the shared kit plus actors, effects, chat cards, one combat, fromUuid and dice. Queries go through the kit, so a handler sees the real sending user. Write new engine tests on it, not on a copied mock. (2026-12-11)
- The older test files (weapons, caps, logging, report, auto-trigger, push, table-rules) still carry their own small mocks; move one onto the kit only when an item changes it. (2026-12-11)
- The kit's logger stub has no `unclear()`; world.mjs adds it and records it as level "unclear" with the key in `msg`. (2026-12-11)
- engine.test.mjs takes about 6 s, nearly all of it `claim()` sleeping 400 ms per mastery event (WM-9). (2026-12-11, timed per file)
- tests/helpers/world.mjs installs the real `UsedtpLogger.gm` from the pinned usedtp-logger (imported by path, since the package exports only the kit). A test that switches `game.user` to "p1" and calls `askGM` reaches the GM handler with p1 as the sender, as in Foundry. (2026-12-11)

## GM requests and Reject (2.11.0)
- Player to GM: `askGM(name, data)` in engine.mjs over `UsedtpLogger.gm` (logger 1.8.0+). Each request in `GM_REQUESTS` has a validate that checks the sender owns what the data names and rejects unknown keys. Never put ids the GM will delete, move or flag into a request; let the GM find them (Nick: cards with extra "nick", fromId this card and author the sender). (2026-12-11)
- GM to player (Cleave extra attack) stays a plain CONFIG.queries handler, `onExtraAttackQuery`: it runs only when the sender is a GM and the activity's item is this user's. (2026-12-11)
- Lines and their undo data live on the attack card, which the rolling player owns and can edit. `undo()` re-checks every target against the card at Reject time; keep that true for any new line type. (2026-12-11)
- Escape every name that goes into HTML with `esc` from scripts/shared.mjs. Inferred, not checked in Foundry source: v14 DialogV2 writes button labels into HTML unescaped, so labels are escaped too; if it does escape them, a name with & shows as &amp; (cosmetic). (2026-12-11)

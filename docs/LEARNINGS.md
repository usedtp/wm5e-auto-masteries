# Learnings for agents working on wm5e-auto-masteries

One line each: what happens, what to do, date, how checked. Shared usedtp facts (CI, test kit, logger API, v14 sockets and queries) are in usedtp-logger docs/LEARNINGS.md; read that first.

## CI and tests
- CI is the shared usedtp workflow, pinned by SHA in .github/workflows/check.yml (both the `uses` SHA and `ci-ref`); the required status check is named "check / check". `npm install` once before `npm test`. (2026-12-11)
- `npm test` runs every tests/*.test.mjs with `node --test`, each file in its own process, so a new test file needs no package.json edit and one failing file no longer hides the rest. (2026-12-11)
- Engine tests use tests/helpers/world.mjs: the shared kit plus actors, effects, chat cards, one combat, fromUuid and dice. Queries go through the kit, so a handler sees the real sending user. Write new engine tests on it, not on a copied mock. (2026-12-11)
- The older test files (weapons, caps, logging, report, auto-trigger, push, table-rules) still carry their own small mocks; move one onto the kit only when an item changes it. (2026-12-11)
- The kit's logger stub has no `unclear()`; world.mjs adds it and records it as level "unclear" with the key in `msg`. (2026-12-11)
- engine.test.mjs takes about 6 s, nearly all of it `claim()` sleeping 400 ms per mastery event (WM-9). (2026-12-11, timed per file)

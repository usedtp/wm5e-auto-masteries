# WM5E Auto Masteries: guide for agents

Foundry VTT v14 module for dnd5e 6.x: sets 2024 PHB weapon masteries on weapons, counts them per class level, and runs the mastery engine (Sap, Vex, Slow, Topple, Push, Graze, Cleave, Nick) with GM requests. Entry point: scripts/main.mjs (hook wiring only). Read the "CI and tests" lines of docs/LEARNINGS.md before changing tests, and add a line there for every bug you find or rule you learn.

## Tests
- `npm install` once. `npm test` runs every tests/*.test.mjs with node:test, failures only, one total line. `npm run check` runs what CI runs: syntax, lint, tests, module.json, coverage.
- One file in full: `node --test --test-reporter=spec tests/<file>.test.mjs`.
- Helpers, both on the usedtp-logger test kit v2 (`usedtp-logger/test-kit`):
  - tests/helpers/world.mjs: engine tests (actors, effects, chat cards, combat, dice). `setupWorld({ t })` puts timers on fake time.
  - tests/helpers/module.mjs: the whole module loaded once per file (`loadModule()`), for hooks, weapon data, caps, logging, settings and the report bar.
- Never mock `game`, `ui`, `Hooks`, `foundry` or `CONFIG` in a test file. If the kit lacks something, add it to a helper with a comment starting `KIT-GAP:`.
- No real wait over 50 ms: use `fastTime(t)` or `t.mock.timers`. Do not read scripts/ source from a test (the diag.mjs and console checks are the only source checks).
- One behaviour per test. Pure rules (rules.mjs, push.mjs) are tested with no mocks.
- Anything only real Foundry or dnd5e knows (server data, canvas, sheets, dice) is a live self-test step in scripts/selftest.mjs, not a mock.
- The shared testing guide for all usedtp modules is kept in the project's files at foundry-testing/TESTING-GUIDE.md.
- Live self-test steps: write new ones with `t.check` (the list form: place, do, expect, never; usedtp-logger README, "Live steps: the list form"), copied from the closest passing step (`node node_modules/usedtp-logger/ci/live-steps.mjs --like "<words>"`). CI step livesteps refuses fixed waits (setTimeout, pause, sleep) in live step files and any rise above live-steps-baseline.json. A new kind of live fault is fixed in the kit, not with a note here.

## Rules for changes
- CI also breaks your changed lines in scripts/ on purpose (9 in 10 must make a test fail, inside the check's usual time), and a CHANGELOG fix line needs a test that fails on the code before the fix and must end with `(why: <cause>)`, one of the causes in usedtp-logger ci/breakcheck.mjs `WHY`. Test fault counts in test-quality-baseline.json only go down (`node node_modules/usedtp-logger/ci/test-quality.mjs --write` after lowering one). The issue "Breaks no test caught (nightly)" lists breaks you must catch when you change those files.
- New code that reads a token's position, picks the active GM, checks what a player can see, saves a file, whispers the GMs or looks up 2024 content uses `UsedtpLogger.doors` (usedtp-logger README, "Doors"). CI counts the raw uses left in scripts/ (test-quality-baseline.json, raw* kinds); they only go down.
- Branch and PR; merge only after the "check / check" CI job passes. Test-only changes merge without a release. A change to module code gets a release: CHANGELOG `## x.y.z` and module.json version in the same PR. Every release keeps its tag, zip and manifest.
- No player character names anywhere (code, tests, docs, commits).
- Logging: `import { log } from "./diag.mjs"`. scripts/diag.mjs must match usedtp-logger templates/diag.mjs except MODULE_ID and TITLE.

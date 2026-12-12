# Learnings for agents working on wm5e-auto-masteries

One line each: what happens, what to do, date, how checked. Shared usedtp facts (CI, test kit, logger API, v14 sockets and queries) are in usedtp-logger docs/LEARNINGS.md; read that first.

## CI and tests
- CI is the shared usedtp workflow, pinned by SHA in .github/workflows/check.yml (both the `uses` SHA and `ci-ref`); the required status check is named "check / check". `npm install` once before `npm test`. (2026-12-11)
- `npm test` runs every tests/*.test.mjs with `node --test`, each file in its own process, so a new test file needs no package.json edit and one failing file no longer hides the rest. (2026-12-11)
- Every test file is node:test on the shared kit v2 (usedtp-logger pinned at bd31fd3). Engine tests: tests/helpers/world.mjs (kit plus actors, effects, chat cards, one combat, fromUuid, dice). Whole-module tests (hooks, weapons, caps, logging, settings, report bar): tests/helpers/module.mjs, which loads scripts/main.mjs once per file. No test file mocks game, ui, Hooks, foundry or CONFIG. (2026-12-11)
- KIT-GAPs in tests/helpers/module.mjs: game.settings.settings and onChange on set, User isSelf and isActiveGM, ChatMessage.getWhisperRecipients, game.packs, CONFIG.DND5E, Actor and Item _source/updateSource/itemTypes/classes/identifier/advancement, DialogV2.prompt, a minimal DOM element. In world.mjs: dnd5e cards, toggleStatusEffect, rollSavingThrow, DamageRoll. (2026-12-11)
- The engine's 400 ms claim wait runs on fake time: `setupWorld({ t })` or `fastTime(t)` mocks setTimeout and ticks 100 ms per event-loop turn. engine.test.mjs went from 6.5 s to 0.25 s; `npm run check` runs in about 2 s. The 60 s prompt timeout needs 600 turns, so it never fires by accident. (2026-12-11, timed)
- The kit logger records `unclear(key, msg, data)` as `{ level: "warn", key, category: "unclear-auto" }` and drops a repeated key for the whole process; use `env.unclear(prefix)`. The guard logs "<label> failed" and shows an error notice. (2026-12-11)
- main.mjs registers `ready` with Hooks.once, and the kit runs a once-hook only once, so a test cannot re-run ready. Test the auto-trigger through the setting's onChange (`game.settings.set(MOD, "autoTrigger", ...)`). The old mock re-ran ready, which real Foundry never does. (2026-12-11)
- Coverage floor is on: coverage-baseline.json holds each scripts/ file's line percent and `npm run check` fails when one drops. After adding tests, raise it with `node node_modules/usedtp-logger/ci/coverage.mjs --write`. (2026-12-12)
- Push and its prompts are tested on world.mjs `pushScene()` (KIT-GAP: canvas grid, tokens, walls as blocking segments) and `dialog` (KIT-GAP: DialogV2.query and wait with queued answers). masteries/push.mjs and prompt.mjs went from 17% and 43% to 100%. (2026-12-12)
- Real data shapes: the live self-test step "Fixtures" (2.15.0) saves Data/wm5e-auto-masteries-fixtures/foundry-<v>-dnd5e-<v>.json (actor, Mace, Fire Bolt from dnd5e.spells24, token, Sap attack card, roll). Copy it into tests/fixtures/live/ and check helper shapes against it; until then the helpers' dnd5e shapes are guesses. A new scripts/ file needs a Node test, or the coverage floor fails it as not loaded. (2026-12-12)

## GM requests and Reject (2.11.0)
- Player to GM: `askGM(name, data)` in engine/queries.mjs over `UsedtpLogger.gm` (logger 1.8.0+). Each request in `GM_REQUESTS` has a validate that checks the sender owns what the data names and rejects unknown keys. Never put ids the GM will delete, move or flag into a request; let the GM find them (Nick: cards with extra "nick", fromId this card and author the sender). (2026-12-11)
- GM to player (Cleave extra attack) stays a plain CONFIG.queries handler, `onExtraAttackQuery`: it runs only when the sender is a GM and the activity's item is this user's. (2026-12-11)
- Lines and their undo data live on the attack card, which the rolling player owns and can edit. `undo()` re-checks every target against the card at Reject time; keep that true for any new line type. (2026-12-11)
- Escape every name that goes into HTML with `esc` from scripts/shared.mjs. Inferred, not checked in Foundry source: v14 DialogV2 writes button labels into HTML unescaped, so labels are escaped too; if it does escape them, a name with & shows as &amp; (cosmetic). (2026-12-11)

## PHB rule fixes (2.12.0)
- Mastery effects carry `applied` stamps with `combatId` and `combatantId`. `onCombatEnd` (deleteCombat) and `onCombatantRemoved` (deleteCombatant) end sources by those stamps on the active GM only; they reuse the same `expireSources` and `approveLines` as turn changes.
- dnd5e leaves `system.ability` blank on an attack card when the activity uses its default. Resolve it through `message.getAssociatedActivity().ability`, never by guessing Strength. No ability found: modifier 0 plus an unclear log, so a wrong DC is visible.
- Cleave damage is decided by the card the damage was rolled from. The third argument of `dnd5e.preRollDamageV2` (message config) is read for `data.flags.dnd5e.originatingMessage`, `data.system.originatingMessage` and `data.system.origin`. Inferred from dnd5e's attack-to-damage flow, not checked in a live world yet: if Cleave damage keeps the modifier when rolled from the sheet, check this shape first.
- Token dispositions: FRIENDLY 1, NEUTRAL 0, HOSTILE -1, SECRET -2. Display Name modes: NONE 0, CONTROL 10, OWNER_HOVER 20, HOVER 30, OWNER 40, ALWAYS 50. A player sees the name for HOVER and ALWAYS, and for the owner modes only as owner.
- Weapon-name matching is whole words (up to 3 joined: "Light Hammer" = lighthammer). Two different weapon keys in one name means no guess.
- Changing when a dialog appears breaks the live self-test (scripts/selftest.mjs), which clicks prompts by `data-action`. Grep it whenever a prompt is added or removed. Sandbox tokens take their disposition from the actor's `prototypeToken`.
- Running eslint locally: copy the shared config (node_modules/usedtp-logger/ci/eslint.config.mjs) next to an eslint install, because the config resolves its plugins from its own folder.

## File layout (2.13.0)
- scripts/main.mjs is hook wiring only (one init, one setup, one ready). Features: weapons.mjs (weapon data, description note, sweep), caps.mjs (PHB caps, over-cap warning, repair), legacy-wm5e.mjs (Automated Masteries 5e auto-trigger), report.mjs, selftest.mjs.
- scripts/engine/engine.mjs is only a list of re-exports; everything imports the engine through it. The code is in core.mjs (state, house rules, claim, lookups, attack ability), store.mjs (effects with sources), lines.mjs (card lines, Reject), prompt.mjs (asking a player), queries.mjs (GM requests, extra-attack query), settings.mjs, hooks.mjs, ui.mjs, and masteries/<name>.mjs. rules.mjs and push.mjs stay pure (no Foundry globals).
- To change one mastery, read masteries/<name>.mjs and what it imports. Sap, Slow and Vex are in masteries/index.mjs (they are only effects with sources).
- MOD, esc, flag and setting live in scripts/shared.mjs. Do not redefine them in a file.
- The shared eslint config does not turn on no-undef (Foundry globals), so a missing import is not a lint error. After moving code between files, run eslint once with `--rule 'no-undef: error'` on the old and new files and compare the lists of undefined names: they must match.
- The macros call the module api (masteryCap, levelUpPicks, cleaveCheck) instead of copying its rules, so they cannot drift.

## Logger 1.9.0 and small fixes (2.14.0)
- scripts/diag.mjs must be the logger's templates/diag.mjs with only MODULE_ID and TITLE changed (CI checks it from logger minimum 1.9.0). It reaches the logger through globalThis.UsedtpLogger.forModule, which the kit installs.
- log().report() outcomes: "logged", "sent", "queued" mean kept; "rejected" and the fallback's "not-saved" mean not kept. Map anything else to "not saved", never to "queued".
- Card buttons lock by a key (message, line, action) in an in-memory set, because a chat card is redrawn with fresh buttons while an action runs.
- Not done from WM-9: skipping the 400 ms claim when only one GM browser is open. Foundry gives a browser no count of another browser logged in as the same user, so the claim stays. The 200-message scan at a turn change is in memory only; only its writes were batched.

## Mastery hint (2.16.0)
- The hint (engine/hint.mjs) runs on the `targetToken` hook in the targeting player's browser and only reads data; the fit rules are pure (`masteryFit`, `masteryHint` in rules.mjs). Known mastery before an attack is `knownMastery(actor, item)` in core.mjs: the weapon's mastery when `system.traits.weaponProf.mastery.value` holds its `system.type.baseItem`, the same test report.mjs uses. The live self-test step "Mastery hint" checks it matches what dnd5e records on the attack card. (2026-12-12, Node tests; live check pending)
- Inferred, not checked in Foundry source: Foundry updates `game.user.targets` before it calls `targetToken`, so the hint reads `targets.size === 1` to skip multi-target picks. Tests set `game.user.targets` themselves. If the hint never shows live, check this first. (2026-12-12)
- An unregistered setting in the kit returns undefined, not the `setting()` fallback (it only falls back on a throw). Register the real setting in the test (`E.registerHintSetting()`) and change it with `game.settings.set`. (2026-12-12, failed until fixed)
- tests/helpers/world.mjs `arm(actor, specs)` gives an actor equipped weapons with base items and known masteries; `hintScene({ tokens, controlled })` (KIT-GAP) gives canvas.tokens.controlled and a measured 5 ft grid. (2026-12-12)

## Masteries outside combat (2.17.0)
- `applyStamp(actor)` in core.mjs gives every application a stamp: the combat turn when the attacker is in a started combat, otherwise `{ combatId: null, combatantId: null, actorUuid, at: game.time.worldTime }`. `turnStamp` still means "in a started combat" (the hint's your-turn check). Use `applyStamp` for anything stored on a line or effect. (2026-12-12)
- Outside sources end on the attacker's own turn event in any combat (`sourceExpires` matches `event.actorUuid`, so `onTurnChange` puts the combatant's actor uuid on each event), or by the clock (`outsideExpired`, 6 s, on `updateWorldTime`). The holders are found through the lines' `effectUuid` (`outsideHolders` in store.mjs), because the target may not be in the combat. (2026-12-12, Node tests)
- Inferred, live check pending: Foundry v14 fires `combatTurnChange` when a combat starts (round 0 to round 1), and `updateWorldTime(worldTime, delta)` on every client. If ambush Sap outlives the attacker's first turn, check the first; if it never ends without combat, check the second. (2026-12-12)
- tests/engine.test.mjs "no mastery outside combat" asserted the old Foundry-only limit; it now covers only the Automated Masteries 5e check, and outside combat lives in tests/outside-combat.test.mjs. world.mjs `clock(s)` (KIT-GAP) sets game.time.worldTime. (2026-12-12)

## Levels 1 to 20 (2.17.1)
- Bug in 2.16.0, hint.mjs: the mastery hint listed only each weapon's own mastery, so a Fighter of level 9+ never saw Tactical Master's Push, Sap or Slow. Fix: read system.traits.weaponProf.mastery.bonus, where dnd5e keeps feature-granted masteries and builds the attack dialog's choices (WeaponData masteryOptions). Inferred from dnd5e source knowledge; the live self-test step "Tactical Master" checks both. (2026-12-12, Node tests at levels 1, 5, 11, 20)
- Level-dependent rules and where they read the level: mastery counts (caps.mjs, class item system.levels, table matches PHB 2024); Topple DC (system.attributes.prof, dnd5e computes it from level); the attack's mastery (message.system.mastery, dnd5e records the dialog choice, so a Tactical Master swap applies with no extra code). Nick and Cleave are once per turn at every level, Extra Attack does not change that. (2026-12-12)
- Test note: calling setupWorld({ t }) twice in one test throws ERR_INVALID_STATE (fake timers already on); one subtest per level with t.test. arm() keeps the known bases of an earlier arm() on the same actor. (2026-12-12)

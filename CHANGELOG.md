# Changelog

All notable changes to WM5E Auto Masteries. Versions follow [Semantic Versioning](https://semver.org):
MAJOR for breaking changes, MINOR for new features, PATCH for fixes.

## [2.17.1] - 2026-12-12
### Fixed
- Mastery hint for a Fighter of level 9 or higher: it now also lists the Push, Sap or Slow that Tactical Master lets them use instead of a weapon's own mastery, read from the same dnd5e data as the attack dialog. Before, it showed only each weapon's own mastery. A swap is left out when another weapon already has that mastery.
- Checked every rule that changes with level for levels 1 to 20: mastery counts per class, Topple's DC (uses the attacker's current Proficiency Bonus), and an attack that uses a Tactical Master mastery. Only the hint needed a fix.

## [2.17.0] - 2026-12-12
### Changed
- Weapon masteries work outside a started combat, as the 2024 PHB has no combat-only limit. An ambush before initiative applies its mastery. Sap, Slow and Vex from such an attack end at the attacker's first turn in a combat (start or end, as the mastery says), or once the game clock moves 6 seconds (one round), whichever comes first; their card lines count as approved then. Outside combat, Cleave and Nick are once per 6 seconds of game clock, and Nick needs no turn order.

## [2.16.0] - 2026-12-12
### Added
- Mastery hint before an attack. When a player targets one creature on their turn, a note lists up to 3 of their equipped weapons whose mastery fits that creature, best first, and says when Vex gives them Advantage. It leaves out masteries that cannot help (Topple on a Prone creature, Push on a creature too large, a second Sap or Slow, Cleave with no second enemy in reach, Cleave or Nick already used this turn). Advice only; each player can turn it off in their own settings.

## [2.15.0] - 2026-12-12
### Added
- The live self-test saves real Foundry and dnd5e data (the test fighter, its Mace, a Fire Bolt spell, its token, the Sap attack card and its roll) as one JSON file per Foundry and dnd5e version in Data/wm5e-auto-masteries-fixtures/. Copied into tests/fixtures/live/, it lets the Node tests check against real data shapes.
### Changed
- Tests run on node:test and the shared usedtp test kit v2 in about 2 seconds, with a coverage floor. Push and the player prompt are fully tested.

## [2.14.0] - 2026-12-11
### Fixed
- A report that was not kept no longer tells the player it was queued. Without usedtp Logger, or when the logger rejects it, the player now sees "The report was not saved".
- Card buttons (Roll save, Approve, Reject, Light attack (Nick), Apply mastery) are disabled while their action runs, so a double click acts once. Before, two quick clicks could roll Topple's save twice or make two Nick attacks.
- A chat card that fails to draw its mastery lines or report buttons is logged once per session, not on every chat log redraw.
### Changed
- Requires usedtp Logger 1.9.0 or later; scripts/diag.mjs is the logger's shared adapter template.
- The turn claim reuses one flag on the combat instead of adding one per turn, and line approvals at a turn change go out in one write.
- README requirements match module.json (dnd5e 6.0.0 or later, tested on 6.1.2; Foundry tested on 14.371).

## [2.13.0] - 2026-12-11
### Fixed
- The mastery audit macro failed on its first lines: it read a "grant" setting that was removed in 2.2.0. It also failed when Automated Masteries 5e was not installed. It now takes each character's cap and level-up picks from the module (api.masteryCap, api.levelUpPicks).
- The Cleave check macro explained Automated Conditions 5e's Cleave rules, not this module's. It now lists every token with the module's own reasons (api.cleaveCheck): hidden, at 0 HP, too far from the first target, beyond reach, and whether it is hostile.
### Changed
- Code split by feature so each change touches one small file: the engine into engine/core, store, lines, prompt, queries, settings, hooks, ui and one file per mastery; main.js into main.mjs (hook wiring only), weapons.mjs, caps.mjs and legacy-wm5e.mjs. No change to play.
- The module api adds levelUpPicks and cleaveCheck for macros.

## [2.12.0] - 2026-12-11
### Fixed
- Mastery effects end when the combat is deleted, and the effects a combatant applied end when that combatant is removed. Before, Slow, Sap and Vex from a finished fight stayed on actors until removed by hand.
- Topple's DC and Graze's damage use the ability the attack really used. A blank ability on the attack card (Finesse or ranged weapons left on the default) now resolves through the attack itself instead of falling back to Strength. If no ability can be found, the modifier is 0 and an unclear entry is logged.
- Cleave's damage drops a positive modifier when it is rolled from the Cleave card in any way, not only by clicking the card's button. Rolled from the sheet, the actor's latest attack card from that weapon decides.
- Weapon names match whole words only. "Spiked Chain" no longer becomes a pike; "Great Club" and "Light Hammer" still match; a name with two weapons ("Spear and Dagger") gets no guess and is logged as unclear.
### Changed
- Push asks the attacking player even when only 5 ft is open, with a no-push choice (2024 PHB: "you can push"). The house rule "Push always the full 10 ft" still skips the prompt.
- Cleave asks unless the only creature in reach is hostile to the attacker, so it never rolls against an ally or a neutral creature on its own. A creature whose name its token hides from that player shows as "Unknown creature".
- The live self-test sets token dispositions and answers the new 5 ft Push prompt.

## [2.11.0] - 2026-12-11
### Security
- Players' browsers now ask the GM through usedtp Logger's GM requests, which tell the GM who asked. The GM acts only on what that player owns: a Sap or Vex effect on their own actor, damage to a creature they own, and the Nick cards they made. Before, any player could make the GM's browser delete any document by its id. Requires usedtp Logger 1.8.0 or later.
- Reject checks every line against its attack card before it undoes anything: the effect source must come from this card, a deleted card must be one this module made for it, a cleared flag must be on the attacker, Prone is removed only from the target, and a token moves back only if it is the target and within 10 ft. Anything else is skipped and logged.
- The GM's browser makes a Cleave attack in a player's browser only when the GM asked and the weapon is that player's own.
- Token, weapon and actor names are escaped in dialog buttons, dialog titles and GM chat cards (over-cap warning, repair, undo repair, sweep).
### Changed
- Tests run with node --test on the shared usedtp test kit; every pull request runs the shared usedtp check.

## [2.10.2] - 2026-11-29
### Fixed
- Push and Cleave read where tokens end up, not where they are drawn. On Foundry v14 a token's position follows its move animation for a moment. An attack made right after moving could push in the wrong direction, start the push partway along the path, test the wrong squares for other tokens, or miss a Cleave target. Reject now puts the target back on its saved square.

## [2.10.1] - 2026-11-29
### Fixed
- Live self-test: two Push steps (and sometimes Cleave) failed when house rules were on in the world. Cause: the suite used the world's house rules. With "Push, the attacker picks the direction" on, a direction prompt opened instead of the 5 or 10 ft prompt. With "Push always the full 10 ft" on, no prompt opened and the goblin was left 10 ft away, so Cleave found no second target. The suite now turns every house rule off in the GM's browser while it runs. No world setting is written, and play is unchanged.
- Live self-test: a failed step no longer breaks later ones. Push and Cleave steps start with the goblin on its own square; the Graze AC and the Push wall are reset even when their step fails.

## [2.10.0] - 2026-11-29
### Added
- Works with Table Rules (optional). While it is on, "Allow house rules" and the four house rules are edited in its window instead of on this module's settings page. With it off or removed, they show here as before. Values do not change, and no rule behaves differently.

## [2.9.4] - 2026-11-29
### Changed
- Verified versions: Foundry VTT 14.371 and dnd5e 6.1.2 (the 2.9.3 live self-test passed 15 of 15 on these).

## [2.9.3] - 2026-11-29
### Fixed
- Sap and Vex self-test failures on dnd5e 6.1.2. Cause: Automated Conditions 5e was active. It sets Advantage and Disadvantage on every attack roll before this module's hook runs; in the self-test sandbox it set both, so the Disadvantage from Sap and the Advantage from Vex had no effect.
### Added
- When the world loads, the GM gets a lasting warning to disable Automated Conditions 5e if it is active, with the steps to do it. A usedtp Logger entry records it.
- The live self-test skips itself while Automated Conditions 5e is active, and runs again on the next load.

## [2.9.2] - 2026-11-28
### Fixed
- No more "has no 2024 PHB mastery, the GM sets Mastery by hand" log entries for Nets. The 2024 PHB gives the Net no mastery (it is Adventuring Gear). Seen in the logs for Net, Net +1, Net +2, Net +3.

## [2.9.1] - 2026-11-28
### Changed
- Description and README: the module runs weapon masteries on its own. Automated Masteries 5e must be off; Automated Conditions 5e is not needed.
- Removed the "recommends Automated Masteries 5e" entry from module.json.

## [2.9.0] - 2026-11-06
### Added
- Cleave: on a melee hit, a second attack against a creature (allies included) within 5 ft of the first target and within your reach. One such creature: it attacks at once. Several: the attacking player picks. The extra attack gets its own use card; its damage drops a positive ability modifier. Once per turn. Reject deletes the extra cards.
- Nick: a "Light attack (Nick)" button on the attack card, on the attacker's turn. It rolls the extra attack of the Light property with another equipped Light weapon, as part of the Attack action, in off-hand mode (no positive modifier on damage). Once per turn. Reject deletes it.
- All 8 weapon masteries now follow the 2024 PHB. Live self-test covers Cleave and Nick.

## [2.8.0] - 2026-11-06
### Added
- Push: on a hit, pushes a Large or smaller target straight away from the attacker, along the line from the attacker's center through the target's center. Counts squares the 2024 way (a diagonal square is 5 ft). Stops at the last open square: walls, other tokens and the scene edge block. When both 5 and 10 ft fit, the attacking player is asked; otherwise it goes as far as it can. Reject moves the token back.
- House rules (need "Allow house rules"): the attacker picks the direction; slide 45 degrees when blocked; always the full 10 ft.
- Live self-test covers a 10 ft push, a wall stop at 5 ft, and a Huge target.

## [2.7.1] - 2026-11-06
### Fixed
- Live self-test: the Graze step now sets the test goblin's AC as a whole object. dnd5e 6 ignored the flat-only update, so the miss never happened.

## [2.7.0] - 2026-11-06
### Added
- Topple: on a hit, the attack card shows the DC (8 + the ability modifier the attack used + Proficiency Bonus) and a GM Roll save button. A failed Constitution save makes the target Prone. Reject removes the Prone it added.
- Graze: on a miss, a damage card for the attack's ability modifier, in the weapon's damage type, with the normal Apply tray. Nothing when the modifier is 0 or less. Reject deletes the card.
- Live self-test covers Topple and Graze.
### Fixed
- Live self-test waits for the Slow line, not only the effect. It failed when a second GM browser was online.

## [2.6.0] - 2026-11-06
### Added
- Live self-test for the mastery engine, run by usedtp Logger 1.1.2 or later once per new version: Sap, Vex, Slow, Reject, turn expiry and report context, in a hidden sandbox combat. Skips itself while Automated Masteries 5e is active.

## [2.5.2] - 2026-11-06
### Fixed
- Error and Unclear reports on weapon cards now record which engine applied masteries and the card's mastery result lines, with their Approve or Reject status.

## [2.5.1] - 2026-11-06
### Fixed
- A GM logged in from two browsers no longer applies a mastery twice. One browser claims each decision.
- A rejected mastery line is not re-applied when damage is applied again to the same attack.

## [2.5.0] - 2026-11-06
### Added
- Weapon mastery automation per the 2024 PHB: Sap, Vex, Slow. Idle while Automated Masteries 5e is active.
- Result line on the attack card for each mastery, with GM Approve and Reject. Reject reverses the effect.
- Apply weapon mastery button on damage cards for the GM, for HP changed by hand.
- Settings: Allow house rules (homebrew); House rule: NPCs use weapon masteries.

## [2.4.0] - 2026-11-06
### Added
- Error and Unclear buttons under every weapon attack and damage card, matching Roll Lessons. Reports go to usedtp Logger with the weapon, mastery, base item, mastery used, whether the character knows it, and whether Automated Masteries 5e acted.
- New world setting to turn the buttons off.

## [2.3.0] - 2026-11-06
### Changed
- Diagnostics and reports now go through usedtp Logger. The module requires usedtp Logger 1.0.0 or later.
- Every mastery hook (new weapon, new actor with weapons, change to a character's known masteries) runs guarded: a failure is logged with the weapon, mastery and actor, and Foundry carries on.
- Setting Automated Masteries 5e's auto-trigger is guarded the same way; the old console error is gone.
- The QA and Cleave check macros log failures through usedtp Logger.
- Release builds on every push to main when `module.json` has a new version.
### Added
- "Unclear" entries in usedtp Logger whenever the module hands a decision back to the GM or player: a weapon with no PHB mastery, a character's weapon with a mastery but no base item, a class that is not in the 2024 PHB, a character over their mastery limit, a repair that had to choose which masteries to keep, and an Automated Masteries 5e version without the auto-trigger setting.
- `api.log()` for macros.
- `scripts/diag.mjs`: the only file that talks to usedtp Logger. Without usedtp Logger the module still runs and logs to the console.

## [2.2.0] - 2026-10-12
### Changed
- Never grants weapon masteries to characters. Players pick them at level-up or in Configure Weapons.
- Enemies follow the 2024 PHB: only characters with a Weapon Mastery feature use masteries (turn off Automated Masteries 5e's "Enable NPC Masteries").
### Added
- PHB mastery limits: Barbarian 2/3/4, Fighter 3/4/5/6, Paladin, Ranger and Rogue 2, +1 per Weapon Master feat, 0 for other classes. Multiclass uses the highest single class.
- GM warning when a character knows more masteries than their limit.
- `api.repair()` (dry run), `api.repair({ apply: true })` and `api.undoRepair()` to trim over-limit characters, keeping level-up picks first.
- `api.masteryCap(actor)`.
### Removed
- "Grant player characters their weapon masteries" setting, replaced by "Warn the GM about characters over their mastery limit".
### Fixed
- Characters without Weapon Mastery (for example a Wizard with a Staff) could trigger masteries.

## [2.1.0] - 2026-10-10
### Added
- GM setting "Automatically trigger masteries for" (Everyone on / Everyone off / Each player chooses) that sets Automated Masteries 5e's per-user auto-trigger at login and hides the per-player checkbox.

## [2.0.0] - 2026-10-10
### Changed
- Rebuilt for dnd5e 6.0.x and Foundry v14 (14.367+).
- Weapons are fixed before they are saved (preCreate hooks): no second write, no compendium document loads.
- Writes only when data actually changes; description check compares content, not exact HTML.
- Sweep skips actors without weapons, batches world items, and reports totals with a collapsed manual-setup list.
### Added
- Missing base items filled from the weapon name.
- World settings for description links and base-item matching.
- Natural attacks and compendium packs are never touched.

## [1.2.0] - 2026-10-04
### Changed
- Weapon descriptions link to the system's mastery rule page instead of a text summary.

## [1.1.0] - 2026-10-04
### Added
- Short mastery summary appended to weapon descriptions.

## [1.0.0] - 2026-10-04
### Added
- Fills each weapon's mastery from the 2024 PHB table and a one-time sweep for existing actors.

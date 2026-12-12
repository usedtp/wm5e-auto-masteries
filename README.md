# WM5E Auto Masteries

2024 PHB weapon masteries for Foundry VTT v14 with dnd5e 6.0 or later (tested on 6.1.2). Works on its own: it does not need Automated Masteries 5e or Automated Conditions 5e.

- Applies all 8 weapon masteries on attack cards, with GM Approve and Reject.
- Sets each weapon's 2024 PHB mastery and base item as it is created.
- Links the mastery's rule page at the end of each weapon description.
- Enforces 2024 PHB mastery limits: warns the GM when a character knows too many, and repairs it on request.
- If a world still runs Automated Masteries 5e, the GM can set its auto-trigger for every user. This module's own automation stays idle while that module is on.

It never grants masteries. Players choose them at level-up or in Configure Weapons.

## Requirements
- Foundry VTT 14.367 or later (tested on 14.371)
- dnd5e 6.0.0 or later (tested on 6.1.2)
- [usedtp Logger](https://github.com/usedtp/usedtp-logger) 1.9.0 or later (Foundry offers to install it with this module). Errors and "unclear" cases show under GM Settings, usedtp Logger, Open logs.
- Automated Masteries 5e must be off.
- Automated Conditions 5e must be off. It sets Advantage and Disadvantage on attack rolls itself and can cancel Sap and Vex. The GM gets a warning while it is on, and the live self-test skips itself until it is off.

## Install
In Foundry: Add-on Modules, Install Module, paste this Manifest URL, Install:

```
https://github.com/usedtp/wm5e-auto-masteries/releases/latest/download/module.json
```

Updates then appear under Foundry's Update button.

## First run (GM)
Run once as a Script macro to fix actors and items that existed before install:

```js
await game.modules.get("wm5e-auto-masteries").api.sweep()
```

## Weapon mastery automation (2024 PHB)
Applies weapon masteries exactly as the 2024 Player's Handbook describes. Full rules: `SPEC-masteries.md`.

- **Turn off Automated Masteries 5e** (Manage Modules). While it is active, this automation stays idle and the GM sees a notice.
- **In combat or out of it.** Masteries apply whether or not a combat has started, as the PHB says, so an ambush before initiative still counts. An effect from an attack outside combat (Sap, Slow, Vex) ends at the attacker's first turn in a combat, at the start or end as the mastery says, or once the game clock moves a round (6 seconds), whichever comes first. Its card line counts as approved then too. Outside combat, Cleave and Nick are once per 6 seconds of game clock.
- **Characters only.** dnd5e records a mastery on the attack only when the character knows it. NPCs use masteries only under the house rule.
- **One target per attack.** Attacks with several targets get no mastery and are logged as unclear.
- **Result lines.** Each mastery adds a line to the attack card. The GM sees Approve and Reject. Reject reverses it. At the start of the attacker's next turn, open lines count as approved.
- **Apply weapon mastery.** Slow and Vex apply when damage is applied with Apply Damage. If HP was changed by hand, the GM presses Apply weapon mastery on the damage card.

All 8 masteries are built: Cleave, Graze, Nick, Push, Sap, Slow, Topple, Vex.

- **Topple:** the GM presses Roll save on the attack card. A failed save makes the target Prone.
- **Graze:** a miss posts a Graze damage card; apply it with the normal Apply button.
- **Cleave:** on a melee hit, the second attack is rolled for you when the only creature in reach is hostile to the attacker. Otherwise the attacking player picks one or none, and names their token hides show as "Unknown creature". It gets its own card; roll its damage from there.
- **Nick:** press Light attack (Nick) on the attack card during your turn. It rolls your other equipped Light weapon as part of the Attack action.
- **Mastery hint:** when you target one creature on your turn (or outside combat), a short note lists up to 3 of your equipped weapons whose mastery fits it, best first. It skips what cannot help: Topple on a Prone creature, Push on a Huge creature, a second Sap or Slow, Cleave with no second enemy in reach, Cleave or Nick already used this turn. It also says when Vex gives you Advantage. Advice only. Each player can turn it off (Mastery hint before an attack, a per-browser setting).
- **Push:** the attacking player picks how far (5 or 10 ft, as far as there is room) or no push. Walls, tokens and the scene edge stop it. The GM must be viewing the scene (Foundry needs the canvas to check walls).

Live self-test: with usedtp Logger 1.1.2 or later, the GM's browser plays a short hidden test combat once after each update of this module and reports the result (see usedtp Logger's README). It checks the 2024 PHB rules: house rules are switched off in the GM's browser for the length of the test, without changing any setting.

## House rules and Table Rules
"Allow house rules (homebrew)" and the four house rules are GM world settings, off by default. With the optional [Table Rules](https://github.com/usedtp/table-rules) module on, they are edited in its window and leave this module's settings page. With it off, they show here. Values are stored by this module either way.

## Reporting a mastery problem
Every weapon attack and damage card ends with "Mastery wrong or unclear?" and two buttons, the same as Roll Lessons:
- **Error**: a mastery didn't happen, the wrong one was used, or its effect was wrong.
- **Unclear**: it's not clear whether a mastery should have happened, or what it did.

The player ticks what happened and can add a comment. The report records the weapon, its mastery and base item, the mastery used on the roll, whether the character knows it, whether Automated Masteries 5e acted, the auto-trigger setting and module versions. Reports show in usedtp Logger > Open logs. Turn the buttons off with the "Error and Unclear buttons on weapon cards" setting.

## Mastery limits (2024 PHB)
| Class | Weapon kinds |
| --- | --- |
| Barbarian | 2; 3 at level 4; 4 at level 10 |
| Fighter | 3; 4 at level 4; 5 at level 10; 6 at level 16 |
| Paladin, Ranger, Rogue | 2 |
| Weapon Master feat | +1 |
| Other classes, monsters | 0 |

Multiclass characters use their highest single class.

## Repair over-limit characters (GM)
```js
await game.modules.get("wm5e-auto-masteries").api.repair()                 // dry run, changes nothing
await game.modules.get("wm5e-auto-masteries").api.repair({ apply: true })  // apply
await game.modules.get("wm5e-auto-masteries").api.undoRepair()            // restore removed picks
```

## Settings (world)
| Setting | Default |
| --- | --- |
| Automatically trigger masteries for | Everyone on |
| Add mastery link to weapon descriptions | On |
| Fill missing base items from weapon name | On |
| Warn the GM about characters over their mastery limit | On |
| Error and Unclear buttons on weapon cards | On |
| Allow house rules (homebrew) | Off |
| Mastery hint before an attack (per browser) | On |
| House rule: Push, the attacker picks the direction | Off |
| House rule: Push slides 45 degrees when blocked | Off |
| House rule: Push always the full 10 ft | Off |
| House rule: NPCs use weapon masteries | Off (PHB) |

## Macros
`macros/` holds GM tools: `wm5e-qa.js` (in-world QA suite, sandboxed), `wm5e-mastery-audit.js` (read-only audit report), `cleave-check.js` (explains why Cleave finds no second target).

## Development
```sh
npm test
```

### Releasing a new version
1. Bump `version` in `module.json` (MAJOR.MINOR.PATCH) and add an entry to `CHANGELOG.md`.
2. Push to `main`.

The Release workflow runs when `main` has a `module.json` version with no release yet. It runs the tests, writes the repository URLs into `module.json`, tags the version, and publishes a release with `module.json` and `module.zip`.

/*
 * Mastery engine: applies weapon masteries per the 2024 PHB (see SPEC-masteries.md).
 * - Runs only while Automated Masteries 5e is off, in combat or outside it (an ambush before initiative).
 * - The active GM's browser decides and writes everything. Other browsers ask it through usedtp Logger's GM requests
 *   (UsedtpLogger.gm), which tell the GM who asked. Each request checks that the sender owns what it names.
 * - Each result is a line on the attack card. The GM approves or rejects it until the attacker's next turn starts.
 * - Effects carry their own expiry ("sources"), cleared on combat turn changes, or for attacks outside combat at the
 *   attacker's first combat turn or once the game clock moves a round (6 seconds).
 */

// Every engine module re-exports through here, so main.mjs, report.mjs, the self-test and tests import one path.
export { QUERY_EXTRA, claim, engineActive, conditionsModuleActive, forcePhbRules, turnStamp, applyStamp, masteryFor, knownMastery, findAttack } from "./core.mjs";
export { setLineStatus, updateLine, rejectLine, runLineAction } from "./lines.mjs";
export { registerGMRequests, askGM, performExtraAttack, onExtraAttackQuery } from "./queries.mjs";
export { registerEngineSettings, registerWithHub } from "./settings.mjs";
export { isCleaveDamage, onPreRollDamage, cleaveCheck } from "./masteries/cleave.mjs";
export { nickWeapons, nickAvailable, nickAttack } from "./masteries/nick.mjs";
export { onAttackCreated, onDamageLanded, onPreRollAttack, onRolledAttack, onTurnChange, onCombatEnd, onCombatantRemoved, onWorldTime } from "./hooks.mjs";
export { renderMasteryUI, warnIfOtherEngine } from "./ui.mjs";
export { registerHintSetting, hintFor, onTargetToken } from "./hint.mjs";
import { attackAbilityMod } from "./core.mjs";
import { hostileTo, nameSeenBy } from "./masteries/cleave.mjs";

/** For unit tests only. */
export const _test = { hostileTo, nameSeenBy, attackAbilityMod };

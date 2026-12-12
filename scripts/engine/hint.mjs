// Mastery hint: when a player targets one creature on their turn, a note says which of their weapons' masteries fits it.
// Advice only: it reads the scene and the actors and changes nothing.
import { MOD, flag, setting } from "../shared.mjs";
import { BUILT, masteryHint, turnKey } from "./rules.mjs";
import { engineActive, turnStamp, applyStamp, knownMastery } from "./core.mjs";
import { cleaveCheck } from "./masteries/cleave.mjs";
import { nickWeapons } from "./masteries/nick.mjs";

const REPEAT_MS = 60_000;
const shown = new Map();

export function registerHintSetting() {
  game.settings.register(MOD, "masteryHint", {
    name: "WM5EAM.masteryHint.name", hint: "WM5EAM.masteryHint.hint",
    scope: "client", config: true, type: Boolean, default: true
  });
}

const list = items => items?.contents ?? [...(items ?? [])];

/** The creature this user attacks with: the one token they control, else their assigned character. */
function attackerFor(user, targetDoc) {
  const controlled = (globalThis.canvas?.tokens?.controlled ?? []).map(t => t.document ?? t).filter(d => d?.actor && d.id !== targetDoc.id);
  if (controlled.length === 1) return { actor: controlled[0].actor, tok: controlled[0] };
  if (controlled.length > 1) return null;
  const actor = user?.character;
  if (!actor) return null;
  const tok = list(targetDoc.parent?.tokens).find(t => t.actor?.uuid === actor.uuid || t.actorId === actor.id) ?? null;
  return { actor, tok };
}

/**
 * The hint text for this user targeting this token, or null when there is nothing to say.
 * Null when: the engine is idle, the target is on the attacker's side, it is someone else's turn in combat,
 * or none of the attacker's equipped weapons has a mastery they can use.
 */
export function hintFor(user, targetDoc) {
  if (!engineActive() || !targetDoc?.actor) return null;
  const who = attackerFor(user, targetDoc);
  if (!who?.actor?.isOwner) return null;
  const { actor, tok } = who;
  const target = targetDoc.actor;
  if (target.uuid === actor.uuid) return null;
  if (tok && tok.disposition === targetDoc.disposition && tok.disposition !== 0) return null; // same side
  const stamp = turnStamp(actor);
  if (stamp && game.combats?.get?.(stamp.combatId)?.combatant?.actor?.uuid !== actor.uuid) return null; // not your turn
  const key = turnKey(applyStamp(actor));
  const weapons = list(actor.items).filter(i => i.type === "weapon" && i.system?.equipped && i.system?.activities?.find?.(a => a.type === "attack"));
  const options = [];
  const extras = [];
  for (const item of weapons) {
    const mastery = knownMastery(actor, item);
    if (!mastery || !BUILT.has(mastery)) continue;
    const melee = item.system.activities.find(a => a.type === "attack")?.attack?.type?.value !== "ranged";
    const o = { weapon: item.name, mastery, melee };
    if (mastery === "cleave" && melee && tok && targetDoc.parent?.grid) {
      o.cleaveTarget = cleaveCheck(targetDoc.parent, tok, targetDoc, item).some(c => c.ok && c.hostile);
    }
    if (mastery === "nick") o.nickWeapon = nickWeapons(actor, item).length > 0;
    options.push(o);
    for (const extra of tacticalMasteries(actor, item, mastery)) extras.push({ weapon: `${item.name}, Tactical Master`, mastery: extra, melee });
  }
  // A Tactical Master swap is listed only when no weapon already has that mastery of its own.
  for (const o of extras) if (!options.some(x => x.mastery === o.mastery)) options.push(o);
  if (!options.length) return null;
  const has = m => list(target.effects).some(e => flag(e, "mastery") === m);
  return masteryHint(options, {
    target: targetDoc.name ?? target.name,
    prone: !!target.statuses?.has?.("prone"),
    size: target.system?.traits?.size,
    sapped: has("sap"),
    slowed: has("slow"),
    vexReady: list(actor.effects).some(e => flag(e, "mastery") === "vex" && flag(e, "targetUuid") === target.uuid),
    cleaveUsed: !!key && actor.getFlag?.(MOD, "cleaveTurn") === key,
    nickUsed: !!key && actor.getFlag?.(MOD, "nickTurn") === key
  });
}

/**
 * Fighter level 9 Tactical Master (2024 PHB): with a weapon whose mastery you know, you can use Push, Sap or Slow
 * for that attack instead. dnd5e keeps the masteries a feature adds in system.traits.weaponProf.mastery.bonus and
 * offers them in the attack dialog beside the weapon's own; the hint reads the same set, so it offers only what the
 * dialog does. Characters only; an empty or missing set gives nothing.
 */
export function tacticalMasteries(actor, item, own) {
  if (actor?.type !== "character" || !own) return [];
  const bonus = actor.system?.traits?.weaponProf?.mastery?.bonus;
  return [...(bonus ?? [])].filter(m => m !== own && BUILT.has(m));
}

/** targetToken hook (this browser's user only): show the hint as a notice; the same hint for the same target shows once a minute. */
export function onTargetToken(user, token, targeted) {
  if (!targeted || user !== game.user || !setting("masteryHint", true)) return null;
  if ((game.user.targets?.size ?? 1) !== 1) return null;
  const targetDoc = token?.document ?? token;
  const text = hintFor(user, targetDoc);
  if (!text) return null;
  const now = Date.now();
  const k = `${targetDoc.uuid}|${text}`;
  if (now - (shown.get(k) ?? -Infinity) < REPEAT_MS) return null;
  shown.set(k, now);
  ui.notifications?.info(text);
  return text;
}

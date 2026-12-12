// Engine state and lookups: which engine runs, house rules, the one-browser claim, turn stamps, the attack a message belongs to.
import { log } from "../diag.mjs";
import { MOD, setting } from "../shared.mjs";
import { eligibleMastery } from "./rules.mjs";

const WM5E = "wm5e";

export const HUB = "table-rules";

export const AC5E = "automated-conditions-5e";

export const QUERY_EXTRA = `${MOD}.extraAttack`;

export const RECENT = 200;

const CLIENT = Math.random().toString(36).slice(2, 10);

const CLAIM_MS = 400;

const wait = ms => new Promise(r => setTimeout(r, ms));

/**
 * One browser acts, even when the same GM user is logged in twice (both count as the active GM).
 * Each writes its token to the document, waits for the writes to settle, and only the token that stuck proceeds.
 * `event` names the occasion when the key is reused (one "turn" key per combat, overwritten each turn), so flags
 * do not grow for the whole fight.
 */
export async function claim(doc, key, event = "") {
  if (!doc?.setFlag) return true;
  const token = event ? `${event}:${CLIENT}` : CLIENT;
  await doc.setFlag(MOD, `claims.${key}`, token);
  await wait(CLAIM_MS);
  return doc.flags?.[MOD]?.claims?.[key] === token;
}

export const engineActive = () => !game.modules?.get(WM5E)?.active;

/**
 * Automated Conditions 5e sets Advantage and Disadvantage on attack rolls itself, before this module's hook runs.
 * When it sets both (for example, attacker and target cannot see each other), Sap and Vex cannot change the roll.
 */
export const conditionsModuleActive = () => !!game.modules?.get(AC5E)?.active;

/*
 * The live self-test checks the 2024 PHB rules, so it turns every house rule off in this browser while it runs.
 * Held in memory only: no world setting is written, and a reload always clears it.
 */
let phbOnly = false;

export function forcePhbRules(on) { phbOnly = !!on; }

const homebrewOn = () => !phbOnly && !!setting("homebrew", false);

/** A house rule applies only when "Allow house rules" is on. */
export const house = key => homebrewOn() && !!setting(key, false);

/** Combat position of an actor right now, or null when it is not in a started combat. */
export function turnStamp(actor) {
  if (!actor) return null;
  for (const combat of game.combats?.contents ?? []) {
    if (!combat.started) continue;
    const combatant = combat.combatants.find(c => c.actor?.uuid === actor.uuid || c.actorId === actor.id);
    if (combatant) return { combatId: combat.id, round: combat.round, turn: combat.turn, combatantId: combatant.id };
  }
  return null;
}

/**
 * Stamp for a mastery applied now: the combat turn when the attacker is in a started combat, otherwise an
 * outside-combat stamp (2024 PHB masteries have no combat-only limit: an ambush before initiative still counts).
 */
export function applyStamp(actor) {
  const inCombat = turnStamp(actor);
  if (inCombat) return { ...inCombat, actorUuid: actor.uuid };
  if (!actor) return null;
  return { combatId: null, round: 0, turn: 0, combatantId: null, actorUuid: actor.uuid, at: Number(game.time?.worldTime) || 0 };
}

function npcHasFeature(actor) {
  return !!actor?.items?.some(i => i.type === "feat" && /weapon master/i.test(i.name));
}

/** The mastery this attack message uses, or null. */
export function masteryFor(message) {
  const item = message.getAssociatedItem?.();
  const actor = message.getAssociatedActor?.() ?? item?.parent;
  if (item?.type !== "weapon" || !actor) return null;
  return eligibleMastery({
    actorType: actor.type,
    messageMastery: message.system?.mastery,
    itemMastery: item.system?.mastery,
    homebrew: homebrewOn(),
    npcMode: setting("npcMasteries", "off"),
    npcHasFeature: npcHasFeature(actor)
  });
}

/**
 * The mastery this actor would use with this weapon, before any attack is made. Characters: the weapon's mastery when
 * the character knows its base weapon (dnd5e's own test: system.traits.weaponProf.mastery.value). NPCs: house rule only.
 */
export function knownMastery(actor, item) {
  if (item?.type !== "weapon" || !actor) return null;
  const known = actor.system?.traits?.weaponProf?.mastery?.value;
  const base = item.system?.type?.baseItem;
  const knows = !!base && !!known && (known.has?.(base) ?? [...known].includes(base));
  return eligibleMastery({
    actorType: actor.type,
    messageMastery: knows ? item.system?.mastery : null,
    itemMastery: item.system?.mastery,
    homebrew: homebrewOn(),
    npcMode: setting("npcMasteries", "off"),
    npcHasFeature: npcHasFeature(actor)
  });
}

/** The attack a damage card belongs to: the latest attack from the same use, made before the damage. */
export function findAttack(damageMessage) {
  if (!damageMessage) return null;
  const origin = damageMessage.getOriginatingMessage?.();
  if (origin?.type === "attack") return origin;
  const activity = damageMessage._source?.system?.activity?.uuid;
  const attacks = (origin?.getAssociatedRolls?.("attack") ?? [])
    .filter(m => m.timestamp <= damageMessage.timestamp)
    .filter(m => !activity || m._source?.system?.activity?.uuid === activity);
  return attacks.at(-1) ?? null;
}

export function singleTarget(message) {
  const targets = message.system?.targets ?? [];
  return targets.length === 1 ? targets[0] : null;
}

export function sameTarget(target, actor) {
  if (!target || !actor) return false;
  return target.actor === actor.uuid || (!!actor.token && target.token === actor.token.uuid);
}

/**
 * The ability modifier the attack used. dnd5e records it on the attack card; "" there means the activity's
 * default, which the attack activity resolves itself (Finesse picks the higher of Str and Dex, ranged uses Dex).
 */
export function attackAbilityMod(attackMessage, attacker, item) {
  const activity = attackMessage.getAssociatedActivity?.() ?? item?.system?.activities?.find?.(a => a.type === "attack");
  const ability = attackMessage.system?.ability || activity?.ability || null;
  const mod = ability ? attacker.system?.abilities?.[ability]?.mod : undefined;
  if (!Number.isFinite(mod)) {
    log().unclear(`no-ability:${attackMessage.id}`, "The attack's ability could not be found, so Topple's DC and Graze's damage use a modifier of 0.", { messageId: attackMessage.id, ability, weapon: item?.name ?? null });
    return { ability, mod: 0 };
  }
  return { ability, mod };
}

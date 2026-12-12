// dnd5e and combat hooks: new attack cards, landed damage, Advantage and Disadvantage, turn and combat changes.
import { log } from "../diag.mjs";
import { flag } from "../shared.mjs";
import { TIMING, BUILT, attackOutcome, sourceExpires, outsideExpired } from "./rules.mjs";
import { claim, engineActive, applyStamp, masteryFor, findAttack, singleTarget, sameTarget } from "./core.mjs";
import { expireSources, approveLines, combatActors, outsideLines, outsideHolders } from "./store.mjs";
import { hasLine } from "./lines.mjs";
import { askGM } from "./queries.mjs";
import { applyMastery } from "./masteries/index.mjs";

/** Context shared by attack- and damage-time decisions. Null when nothing should happen. */
async function attackContext(attackMessage) {
  if (attackMessage?.type !== "attack") return null;
  const mastery = masteryFor(attackMessage);
  if (!mastery || !BUILT.has(mastery)) return null;
  const item = attackMessage.getAssociatedItem();
  const attacker = attackMessage.getAssociatedActor?.() ?? item.parent;
  const stamp = applyStamp(attacker); // in a started combat or not (an ambush before initiative still counts)
  if (!stamp) return null;
  const target = singleTarget(attackMessage);
  if (!target) {
    if ((attackMessage.system?.targets ?? []).length > 1) log().unclear(`multi-target:${attackMessage.id}`, "Attack has more than one target, so no weapon mastery was applied.", { messageId: attackMessage.id, mastery });
    return null;
  }
  const outcome = attackOutcome(attackMessage.rolls?.[0], target.ac);
  if (!outcome) return null;
  const targetActor = (await fromUuid(target.token))?.actor ?? await fromUuid(target.actor);
  if (!targetActor) return null;
  return { mastery, item, attacker, stamp, target, targetActor, outcome, attackMessage };
}

/** Active GM: a new attack card was created. Applies masteries decided at attack time. */
export async function onAttackCreated(message) {
  if (!engineActive() || !game.user?.isActiveGM || message?.type !== "attack") return;
  if (flag(message, "extra") === "cleave") return; // the Cleave attack itself does not Cleave again
  const ctx = await attackContext(message);
  if (!ctx || TIMING[ctx.mastery]?.on !== "attack" || ctx.mastery === "nick") return; // Nick is a button
  if (TIMING[ctx.mastery].needs === "hit" && !ctx.outcome.hit) return;
  if (TIMING[ctx.mastery].needs === "miss" && !ctx.outcome.miss) return;
  if (hasLine(message, ctx.mastery)) return;
  if (!(await claim(message, `${ctx.mastery}`))) return;
  if (hasLine(message, ctx.mastery)) return;
  await applyMastery(ctx.mastery, ctx);
}

/** Active GM: damage was applied to an actor (or the GM pressed Apply weapon mastery). */
export async function onDamageLanded({ messageId, targetUuid, manual = false }) {
  const damage = game.messages.get(messageId);
  if (damage?.type !== "damage") return null;
  const attack = findAttack(damage);
  const ctx = await attackContext(attack);
  if (!ctx || TIMING[ctx.mastery]?.on !== "damage" || !ctx.outcome.hit) return null;
  if (!manual) {
    const hurt = await fromUuid(targetUuid);
    if (!sameTarget(ctx.target, hurt)) return null;
  }
  if (hasLine(attack, ctx.mastery)) return null;
  if (!(await claim(attack, `${ctx.mastery}`))) return null;
  if (hasLine(attack, ctx.mastery)) return null;
  return applyMastery(ctx.mastery, ctx);
}

function currentTargetActors() {
  return [...(game.user?.targets ?? [])].map(t => t.actor).filter(Boolean);
}

/** dnd5e.preRollAttackV2: Sap gives Disadvantage; Vex gives Advantage against its target. */
export function onPreRollAttack(config) {
  if (!engineActive()) return;
  const actor = config?.subject?.actor;
  if (!actor) return;
  const sap = actor.effects.find(e => flag(e, "mastery") === "sap");
  if (sap) config.disadvantage = true;
  const targets = currentTargetActors();
  const vex = targets.length === 1 ? actor.effects.find(e => flag(e, "mastery") === "vex" && flag(e, "targetUuid") === targets[0].uuid) : null;
  if (vex) config.advantage = true;
}

/** dnd5e.rollAttackV2: the next attack roll used the Sap or Vex, so remove it. */
export async function onRolledAttack(rolls, { subject } = {}) {
  if (!engineActive()) return;
  const actor = subject?.actor;
  if (!actor) return;
  const used = [];
  const sap = actor.effects.find(e => flag(e, "mastery") === "sap");
  if (sap) used.push(sap);
  const targets = currentTargetActors();
  const vex = targets.length === 1 ? actor.effects.find(e => flag(e, "mastery") === "vex" && flag(e, "targetUuid") === targets[0].uuid) : null;
  if (vex) used.push(vex);
  for (const effect of used) {
    if (effect.isOwner) await effect.delete();
    else await askGM("consume", { effectUuid: effect.uuid });
  }
}

/** combatTurnChange on the active GM. */
export async function onTurnChange(combat, prior, current) {
  if (!engineActive() || !game.user?.isActiveGM || !combat) return;
  const actorOf = id => (combat.combatants?.get?.(id) ?? [...(combat.combatants ?? [])].find(c => c.id === id))?.actor?.uuid ?? null;
  const events = [];
  if (prior?.combatantId) events.push({ kind: "end", combatId: combat.id, round: prior.round, turn: prior.turn, combatantId: prior.combatantId, actorUuid: actorOf(prior.combatantId) });
  if (current?.combatantId) events.push({ kind: "start", combatId: combat.id, round: current.round, turn: current.turn, combatantId: current.combatantId, actorUuid: actorOf(current.combatantId) });
  if (!events.length) return;
  if (!(await claim(combat, "turn", `${current?.round ?? 0}-${current?.turn ?? 0}`))) return;

  // Masteries applied before the combat started (outside it) may sit on creatures that are not in it.
  const holders = new Map([...combatActors(combat), ...await outsideHolders()].map(a => [a.uuid, a]));
  await expireSources([...holders.values()], s => events.some(ev => sourceExpires(s, ev)));
  const start = events.find(e => e.kind === "start");
  if (start) await approveLines(l => sourceExpires({ edge: "start", applied: l.applied }, start));
}

/** deleteCombat on the active GM: the fight is over, so every mastery from it ends (PHB durations run on turns). */
export async function onCombatEnd(combat) {
  if (!engineActive() || !game.user?.isActiveGM || !combat?.id) return;
  const fromThis = s => s?.applied?.combatId === combat.id;
  await expireSources(combatActors(combat), fromThis);
  await approveLines(fromThis);
  log().info("combat ended: weapon mastery effects removed", { combatId: combat.id });
}

/** deleteCombatant on the active GM: masteries that combatant applied end with it. */
export async function onCombatantRemoved(combatant) {
  if (!engineActive() || !game.user?.isActiveGM || !combatant?.id) return;
  const combat = combatant.parent ?? combatant.combat;
  const byThem = s => s?.applied?.combatantId === combatant.id && (!combat || s.applied.combatId === combat.id);
  await expireSources([...combatActors(combat), combatant.actor].filter(Boolean), byThem);
  await approveLines(byThem);
}

/**
 * updateWorldTime on the active GM: masteries applied outside combat end once the game clock is a round (6 seconds)
 * past the attack, when no combat turn of the attacker ended them first. Open lines from those attacks are approved.
 */
export async function onWorldTime(worldTime) {
  if (!engineActive() || !game.user?.isActiveGM) return;
  const due = outsideLines().filter(({ line }) => outsideExpired(line.applied, worldTime));
  if (!due.length) return;
  if (!(await claim(due.at(-1).message, "clock", String(worldTime)))) return;
  const expired = s => outsideExpired(s?.applied, worldTime);
  await expireSources(await outsideHolders(), expired);
  await approveLines(l => expired(l));
}

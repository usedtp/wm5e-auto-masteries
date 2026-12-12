// Mastery effects with sources: each source carries its own expiry; the effect goes when its last source does.
import { MOD, flag } from "../shared.mjs";
import { RECENT } from "./core.mjs";

const NAME = { sap: "Sap (weapon mastery)", vex: "Vex (weapon mastery)", slow: "Slow (weapon mastery)" };

const IMG = { sap: "icons/svg/downgrade.svg", vex: "icons/svg/target.svg", slow: "icons/svg/net.svg" };

/**
 * Add a source to the mastery effect on an actor, creating the effect if needed.
 * One effect per mastery per actor (Vex: per target), so Slow and Sap never stack.
 */
export async function addSource(holder, mastery, source, { item, targetUuid } = {}) {
  const existing = holder.effects.find(e => flag(e, "mastery") === mastery && (mastery !== "vex" || flag(e, "targetUuid") === targetUuid));
  if (existing) {
    await existing.setFlag(MOD, "sources", [...(flag(existing, "sources") ?? []), source]);
    return existing;
  }
  const data = {
    name: NAME[mastery],
    img: IMG[mastery],
    origin: item?.uuid ?? null,
    disabled: false,
    transfer: false,
    flags: { [MOD]: { mastery, sources: [source], targetUuid: targetUuid ?? null } }
  };
  if (mastery === "slow") data.system = { changes: [{ key: "system.attributes.movement.bonus", type: "add", value: "-10" }] };
  const [effect] = await holder.createEmbeddedDocuments("ActiveEffect", [data]);
  return effect;
}

export async function removeSource(effect, sourceId) {
  if (!effect) return false;
  const left = (flag(effect, "sources") ?? []).filter(s => s.id !== sourceId);
  if (left.length) await effect.setFlag(MOD, "sources", left);
  else await effect.delete();
  return true;
}

/** Remove every source matching pred from the mastery effects on these actors. */
export async function expireSources(actors, pred) {
  for (const actor of actors) {
    for (const effect of (actor?.effects?.filter?.(e => flag(e, "sources")) ?? [])) {
      const sources = flag(effect, "sources");
      const left = sources.filter(s => !pred(s));
      if (left.length === sources.length) continue;
      if (left.length) await effect.setFlag(MOD, "sources", left);
      else await effect.delete();
    }
  }
}

/** Mark pending lines matching pred approved on recent attack cards, in one write. */
export async function approveLines(pred) {
  const updates = [];
  for (const message of game.messages.contents.slice(-RECENT)) {
    const lines = flag(message, "lines");
    if (!lines?.some(l => l.status === "applied" && pred(l))) continue;
    updates.push({ message, lines: lines.map(l => (l.status === "applied" && pred(l)) ? { ...l, status: "approved" } : l) });
  }
  if (!updates.length) return;
  const many = globalThis.ChatMessage?.implementation?.updateDocuments;
  if (many) await many.call(ChatMessage.implementation, updates.map(u => ({ _id: u.message.id, [`flags.${MOD}.lines`]: u.lines })));
  else for (const u of updates) await u.message.setFlag(MOD, "lines", u.lines);
}

export const combatActors = combat => [...new Map([...(combat?.combatants ?? [])].filter(c => c.actor).map(c => [c.actor.uuid, c.actor])).values()];

/** Open lines on recent attack cards from masteries applied outside combat: [{ message, line }]. */
export function outsideLines() {
  const out = [];
  for (const message of game.messages.contents.slice(-RECENT)) {
    for (const line of flag(message, "lines") ?? []) {
      if (line.status === "applied" && line.applied && !line.applied.combatId) out.push({ message, line });
    }
  }
  return out;
}

/** The actors holding mastery effects from outside-combat attacks (found through the lines' effects). */
export async function outsideHolders() {
  const holders = new Map();
  for (const { line } of outsideLines()) {
    if (!line.effectUuid) continue;
    const actor = (await fromUuid(line.effectUuid))?.parent;
    if (actor?.uuid) holders.set(actor.uuid, actor);
  }
  return [...holders.values()];
}

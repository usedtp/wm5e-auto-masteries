// Lines on the attack card: add, update, run an action, Reject (undo only what belongs to this card).
import { log } from "../diag.mjs";
import { MOD, flag } from "../shared.mjs";
import { singleTarget } from "./core.mjs";
import { removeSource } from "./store.mjs";
import { rollToppleSave } from "./masteries/topple.mjs";

export async function addLine(attackMessage, line) {
  const lines = [...(flag(attackMessage, "lines") ?? []), line];
  await attackMessage.setFlag(MOD, "lines", lines);
}

/** One decision per attack per mastery: a rejected line is not re-applied by later damage. */
export const hasLine = (message, mastery) => (flag(message, "lines") ?? []).some(l => l.mastery === mastery);

export async function setLineStatus(message, lineId, status) {
  const lines = (flag(message, "lines") ?? []).map(l => l.id === lineId ? { ...l, status } : l);
  await message.setFlag(MOD, "lines", lines);
}

export async function updateLine(message, lineId, patch) {
  const lines = (flag(message, "lines") ?? []).map(l => l.id === lineId ? { ...l, ...patch } : l);
  await message.setFlag(MOD, "lines", lines);
}

/** The actor a card's single target is, or null. */
async function cardTargetActor(message) {
  const t = singleTarget(message);
  if (!t) return null;
  return (t.token ? (await fromUuid(t.token))?.actor : null) ?? (t.actor ? await fromUuid(t.actor) : null);
}

/** Cards this module made for an attack card: Graze damage (attackId) or a Cleave or Nick extra attack (fromId). */
const madeFor = (m, message, extras) => !!m && extras.includes(flag(m, "extra")) && (flag(m, "attackId") === message.id || flag(m, "fromId") === message.id);

/**
 * Reverse what a line did: an effect source, a status, a posted card, or a moved token.
 * Lines live on the attack card, which the player who rolled owns and can edit. So every target is checked against
 * the card before the GM's browser touches it; anything else is skipped and logged.
 */
async function undo(line, message) {
  const skip = (what, data) => log().warn(`Reject skipped ${what}: it does not belong to this attack card`, { messageId: message.id, lineId: line.id, ...data });
  if (line.effectUuid) {
    const effect = await fromUuid(line.effectUuid);
    const mine = ["sap", "vex", "slow"].includes(flag(effect, "mastery"))
      && (flag(effect, "sources") ?? []).some(s => s.id === line.id && s.messageId === message.id);
    if (mine) await removeSource(effect, line.id);
    else if (effect) skip("an effect", { effectUuid: line.effectUuid });
  }
  const u = line.undo;
  if (u?.type === "status") {
    const actor = await fromUuid(u.actorUuid);
    if (u.status !== "prone" || !actor || actor.uuid !== (await cardTargetActor(message))?.uuid) return skip("a status", { actorUuid: u.actorUuid, status: u.status });
    if (actor.statuses?.has(u.status)) await actor.toggleStatusEffect(u.status, { active: false });
  } else if (u?.type === "message") {
    const m = game.messages.get(u.messageId);
    if (madeFor(m, message, ["graze"])) await m.delete();
    else if (m) skip("a chat card", { id: u.messageId });
  } else if (u?.type === "messages") {
    for (const id of u.ids ?? []) {
      const m = game.messages.get(id);
      if (madeFor(m, message, ["cleave", "nick"])) await m.delete();
      else if (m) skip("a chat card", { id });
    }
    if (u.clearFlag) {
      const actor = message.getAssociatedActor?.();
      if (actor && u.clearFlag.actorUuid === actor.uuid && ["cleaveTurn", "nickTurn"].includes(u.clearFlag.key)) await actor.unsetFlag(MOD, u.clearFlag.key);
      else skip("a flag", u.clearFlag);
    }
  } else if (u?.type === "move") {
    const token = await fromUuid(u.tokenUuid);
    const gs = token?.parent?.grid?.size ?? 100;
    const near = token && Math.abs(token.x - u.x) <= 2 * gs && Math.abs(token.y - u.y) <= 2 * gs;
    if (!token || token.uuid !== singleTarget(message)?.token || !near) return skip("a token move", { tokenUuid: u.tokenUuid });
    await token.update({ x: u.x, y: u.y }, { animate: false });
  }
}

/** GM Reject: reverse the line's effect, then mark it rejected. */
export async function rejectLine(message, lineId) {
  const line = (flag(message, "lines") ?? []).find(l => l.id === lineId);
  if (!line || line.status !== "applied") return;
  await undo(line, message);
  await updateLine(message, lineId, { status: "rejected", actions: [] });
}

/** GM-only action buttons on a line (Topple: Roll save). */
export async function runLineAction(message, lineId, actionId) {
  const line = (flag(message, "lines") ?? []).find(l => l.id === lineId);
  if (!line || line.status !== "applied") return null;
  if (actionId === "rollSave") return rollToppleSave(message, line);
  log().warn("unknown line action", { messageId: message.id, lineId, actionId });
  return null;
}

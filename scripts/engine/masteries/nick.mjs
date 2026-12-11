// Nick: the Light weapon's extra attack as part of the Attack action, once per turn.
import { MOD, esc, flag } from "../../shared.mjs";
import { lineText, turnKey } from "../rules.mjs";
import { engineActive, turnStamp, masteryFor } from "../core.mjs";
import { addLine, hasLine } from "../lines.mjs";
import { askGM, performExtraAttack } from "../queries.mjs";

/** Light weapons the actor could make the Nick attack with: equipped, Light, not the weapon just used. */
export function nickWeapons(actor, usedItem) {
  return (actor?.items?.contents ?? [...(actor?.items ?? [])]).filter(i => i.type === "weapon" && i.id !== usedItem?.id
    && i.system?.properties?.has?.("lgt") && i.system?.equipped && i.system?.activities?.find?.(a => a.type === "attack"));
}

/** Can this browser show the Nick button on this attack card right now? */
export function nickAvailable(message) {
  if (!engineActive() || message?.type !== "attack" || masteryFor(message) !== "nick" || flag(message, "extra")) return false;
  const actor = message.getAssociatedActor?.();
  if (!actor?.isOwner) return false;
  const stamp = turnStamp(actor);
  if (!stamp) return false;
  const combat = game.combats?.get?.(stamp.combatId);
  if (combat?.combatant?.actor?.uuid !== actor.uuid) return false; // the Light extra attack is on the attacker's turn
  if (actor.getFlag?.(MOD, "nickTurn") === turnKey(stamp)) return false;
  return !hasLine(message, "nick");
}

/** Nick button: the Light property's extra attack, now, as part of the Attack action. Off-hand damage rule. */
export async function nickAttack(message) {
  if (!nickAvailable(message)) return null;
  const actor = message.getAssociatedActor();
  const weapons = nickWeapons(actor, message.getAssociatedItem());
  if (!weapons.length) { ui.notifications?.warn(game.i18n.localize("WM5EAM.nick.noWeapon")); return null; }
  let weapon = weapons[0];
  if (weapons.length > 1) {
    const pick = await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.localize("WM5EAM.nick.title") }, rejectClose: false,
      buttons: weapons.map((w, i) => ({ action: w.id, label: esc(w.name), default: i === 0 }))
    });
    weapon = weapons.find(w => w.id === pick);
    if (!weapon) return null;
  }
  const stamp = turnStamp(actor);
  await actor.setFlag(MOD, "nickTurn", turnKey(stamp));
  const activity = weapon.system.activities.find(a => a.type === "attack");
  const result = await performExtraAttack({ activityUuid: activity.uuid, tokenUuid: null, extra: "nick", fromId: message.id, attackMode: "offhand" });
  await askGM("nickLine", { messageId: message.id });
  return result;
}

/** Nick extra-attack cards the sender made from this attack card. */
export function nickCards(message, sender) {
  return game.messages.contents.filter(m => flag(m, "extra") === "nick" && flag(m, "fromId") === message.id && m.author?.id === sender?.id);
}

/** GM side of the Nick button: one line naming the weapon, with Reject deleting the sender's Nick cards. */
export async function addNickLine(message, sender) {
  if (!message || hasLine(message, "nick")) return null;
  const cards = nickCards(message, sender);
  const actor = message.getAssociatedActor?.();
  const weapon = cards.map(m => m.getAssociatedItem?.()?.name).find(Boolean) ?? "?";
  await addLine(message, {
    id: foundry.utils.randomID(), mastery: "nick", status: "applied", applied: turnStamp(actor),
    text: lineText("nick", { weapon }),
    undo: { type: "messages", ids: cards.map(m => m.id), clearFlag: { actorUuid: actor?.uuid, key: "nickTurn" } }
  });
  return true;
}

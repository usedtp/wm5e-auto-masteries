// Graze: a miss deals the ability modifier as damage.
import { log } from "../../diag.mjs";
import { MOD } from "../../shared.mjs";
import { lineText, grazeDamage } from "../rules.mjs";
import { attackAbilityMod } from "../core.mjs";
import { addLine } from "../lines.mjs";

/** Graze: post a damage card for the attack's ability modifier, in the weapon's damage type. */
export async function applyGraze({ id, attackMessage, attacker, target, targetActor, item, stamp }) {
  const { mod } = attackAbilityMod(attackMessage, attacker, item);
  const amount = grazeDamage(mod);
  if (!amount) return null;
  const type = [...(item.system?.damage?.base?.types ?? [])][0] ?? null;
  const roll = new CONFIG.Dice.DamageRoll(String(amount), {}, { type, properties: [] });
  await roll.evaluate();
  const src = attackMessage._source?.system ?? {};
  const card = await ChatMessage.implementation.create({
    type: "damage",
    rolls: [roll],
    speaker: attackMessage.speaker,
    flavor: game.i18n?.localize?.("WM5EAM.lines.grazeFlavor") ?? "Graze (weapon mastery)",
    whisper: attackMessage.whisper ?? [],
    blind: !!attackMessage.blind,
    system: { activity: src.activity, item: src.item, origin: src.origin ?? null, targets: src.targets ?? [] },
    flags: { [MOD]: { extra: "graze", attackId: attackMessage.id } }
  });
  const typeLabel = type ? (CONFIG.DND5E?.damageTypes?.[type]?.label ?? type).toLowerCase() : null;
  await addLine(attackMessage, {
    id, mastery: "graze", status: "applied", applied: stamp,
    text: lineText("graze", { target: target?.name ?? targetActor.name, damage: amount, type: typeLabel }),
    undo: { type: "message", messageId: card?.id }
  });
  log().info("graze damage posted", { messageId: attackMessage.id, amount, type });
  return card;
}

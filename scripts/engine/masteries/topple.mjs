// Topple: a line with the DC and a GM Roll save button; a failed save makes the target Prone.
import { log } from "../../diag.mjs";
import { lineText, toppleDC } from "../rules.mjs";
import { attackAbilityMod } from "../core.mjs";
import { addLine, updateLine } from "../lines.mjs";

/** Topple: roll the target's Constitution save against the stored DC. Prone on a failure. */
export async function rollToppleSave(message, line) {
  const target = await fromUuid(line.save?.targetUuid);
  if (!target) { log().warn("Topple target is gone", { messageId: message.id }); return null; }
  const rolls = await target.rollSavingThrow({ ability: "con", target: line.save.dc }, { configure: false }, {});
  const roll = rolls?.[0];
  if (!roll) return null;
  const failed = roll.total < line.save.dc;
  let undoData = null;
  if (failed && !target.statuses?.has("prone")) {
    await target.toggleStatusEffect("prone", { active: true });
    undoData = { type: "status", actorUuid: target.uuid, status: "prone" };
  }
  await updateLine(message, line.id, {
    text: lineText("topple", { target: target.name, dc: line.save.dc, total: roll.total, failed }),
    actions: [], undo: undoData
  });
  return failed;
}

/** Topple: line with the DC and a GM Roll save button. */
export async function applyTopple({ id, attackMessage, attacker, target, targetActor, stamp }) {
  const name = target?.name ?? targetActor.name;
  if (targetActor.statuses?.has("prone")) {
    await addLine(attackMessage, { id, mastery: "topple", status: "applied", applied: stamp, text: lineText("topple", { target: name, already: true }) });
    return null;
  }
  const { mod } = attackAbilityMod(attackMessage, attacker, attackMessage.getAssociatedItem());
  const dc = toppleDC(mod, attacker.system?.attributes?.prof);
  await addLine(attackMessage, {
    id, mastery: "topple", status: "applied", applied: stamp,
    text: lineText("topple", { target: name, dc }),
    save: { dc, targetUuid: targetActor.uuid },
    actions: [{ id: "rollSave", label: `${game.i18n?.localize?.("WM5EAM.lines.rollSave") ?? "Roll save"} (DC ${dc})` }]
  });
  ui.notifications?.info(game.i18n?.format?.("WM5EAM.lines.toppleNotice", { target: name, dc }) ?? `Topple: roll ${name}'s DC ${dc} Constitution save on the attack card.`);
  log().info("topple save pending", { messageId: attackMessage.id, dc, target: name });
  return null;
}

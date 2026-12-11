// Applies one mastery to one hit. Sap, Slow and Vex are effects with sources; the others have their own file.
import { log } from "../../diag.mjs";
import { lineText } from "../rules.mjs";
import { addSource } from "../store.mjs";
import { addLine } from "../lines.mjs";
import { applyTopple } from "./topple.mjs";
import { applyGraze } from "./graze.mjs";
import { applyPush } from "./push.mjs";
import { applyCleave } from "./cleave.mjs";

export async function applyMastery(mastery, { attackMessage, attacker, target, targetActor, item, stamp }) {
  const id = foundry.utils.randomID();
  let effect;
  if (mastery === "sap") {
    effect = await addSource(targetActor, "sap", { id, edge: "start", applied: stamp, messageId: attackMessage.id }, { item });
  } else if (mastery === "slow") {
    effect = await addSource(targetActor, "slow", { id, edge: "start", applied: stamp, messageId: attackMessage.id }, { item });
  } else if (mastery === "vex") {
    effect = await addSource(attacker, "vex", { id, edge: "end", applied: stamp, messageId: attackMessage.id }, { item, targetUuid: targetActor.uuid });
  } else if (mastery === "topple") {
    return applyTopple({ id, attackMessage, attacker, target, targetActor, stamp });
  } else if (mastery === "graze") {
    return applyGraze({ id, attackMessage, attacker, target, targetActor, item, stamp });
  } else if (mastery === "push") {
    return applyPush({ id, attackMessage, attacker, target, targetActor, stamp });
  } else if (mastery === "cleave") {
    return applyCleave({ id, attackMessage, attacker, target, targetActor, item, stamp });
  } else return null;
  await addLine(attackMessage, {
    id, mastery, status: "applied", applied: stamp,
    text: lineText(mastery, { target: target?.name ?? targetActor.name }),
    effectUuid: effect?.uuid ?? null
  });
  log().info(`${mastery} applied`, { messageId: attackMessage.id, weapon: item?.name, target: targetActor.name });
  return effect;
}

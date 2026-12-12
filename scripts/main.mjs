// Hook wiring only. Each feature lives in its own file:
// weapons.mjs (weapon data and sweep), caps.mjs (mastery counts), legacy-wm5e.mjs (Automated Masteries 5e),
// engine/ (the 2024 PHB mastery engine), report.mjs (Error and Unclear buttons), selftest.mjs (live self-test).
import { log } from "./diag.mjs";
import { MOD } from "./shared.mjs";
import { onRenderChatMessage, registerReportSetting } from "./report.mjs";
import * as engine from "./engine/engine.mjs";
import { masterySuite } from "./selftest.mjs";
import { registerWeaponSettings, loadWeaponSettings, onPreCreateItem, onPreCreateActor, planItem, processActor, sweep } from "./weapons.mjs";
import { masteryCap, levelUpPicks, sourceKeys, KEY_PATH, onUpdateActor, repair, undoRepair } from "./caps.mjs";
import { registerAutoTriggerSetting, applyAutoTrigger } from "./legacy-wm5e.mjs";

// Settings, GM requests and the extra-attack query. The engine is idle while Automated Masteries 5e is active.
Hooks.once("init", () => {
  registerWeaponSettings();
  registerAutoTriggerSetting();
  registerReportSetting();
  engine.registerEngineSettings();
  engine.registerHintSetting();
  engine.registerGMRequests();
  (CONFIG.queries ??= {})[engine.QUERY_EXTRA] = (data, context) => log().guard("extra attack", () => engine.onExtraAttackQuery(data, context), { extra: data?.extra });
});

// Table Rules sets its api at "init", so house rules are registered at "setup".
Hooks.once("setup", () => log().guard("table rules register", () => engine.registerWithHub()));

Hooks.once("ready", () => {
  log().guard("mastery engine check", () => engine.warnIfOtherEngine());
  // Live self-test, run by usedtp Logger 1.1.0+ once per new version of this module.
  const selfTest = (game.modules.get("usedtp-logger")?.api ?? globalThis.UsedtpLogger)?.selfTest;
  try { selfTest?.register(MOD, masterySuite, { title: "WM5E Auto Masteries" }); } catch (err) { log().error("self-test register", err); }
  loadWeaponSettings();
  game.modules.get(MOD).api = {
    sweep: o => log().guard("sweep", () => sweep(o)),
    repair: o => log().guard("repair", () => repair(o)),
    undoRepair: o => log().guard("undo repair", () => undoRepair(o)),
    processActor, planItem, masteryCap, levelUpPicks, cleaveCheck: engine.cleaveCheck, log
  };
  log().info("ready");
  applyAutoTrigger();
});

// Mastery lines and Error/Unclear buttons on weapon cards. A failure here never breaks the chat card.
// The chat log re-renders every card often, so each failure is logged once per card per session, not on every render.
const renderFailed = new Set();
function renderError(part, err, message) {
  const key = `${part}:${message?.id}`;
  if (renderFailed.has(key)) return;
  renderFailed.add(key);
  log().error(`${part} failed`, err, { messageId: message?.id });
}
Hooks.on("renderChatMessageHTML", (message, html) => {
  try { engine.renderMasteryUI(message, html); } catch (err) { renderError("mastery lines", err, message); }
  try { onRenderChatMessage(message, html); } catch (err) { renderError("report buttons", err, message); }
});

/* ---------- Mastery engine (2024 PHB) ---------- */
Hooks.on("createChatMessage", message => {
  if (message?.type !== "attack") return;
  return log().guard("mastery on attack", () => engine.onAttackCreated(message), { messageId: message.id });
});
// Must stay synchronous: it changes the roll config before the roll.
Hooks.on("dnd5e.preRollAttackV2", config => {
  try { engine.onPreRollAttack(config); } catch (err) { log().error("mastery advantage check", err, { actor: config?.subject?.actor?.name ?? null }); }
});
// Must stay synchronous: it changes the damage parts before the roll.
Hooks.on("dnd5e.preRollDamageV2", (config, dialog, message) => {
  try { engine.onPreRollDamage(config, dialog, message); } catch (err) { log().error("cleave damage modifier", err); }
});
Hooks.on("dnd5e.rollAttackV2", (rolls, data) => log().guard("mastery after attack", () => engine.onRolledAttack(rolls, data), { actor: data?.subject?.actor?.name ?? null }));
Hooks.on("dnd5e.applyDamage", (actor, amount, options) => {
  if (!(amount > 0) || !options?.origin?.id || !engine.engineActive()) return;
  return log().guard("mastery on damage", () => engine.askGM("damage", { messageId: options.origin.id, targetUuid: actor.uuid }), { messageId: options.origin.id, target: actor.name });
});
// Advice only: a note on which weapon mastery fits the creature this user just targeted.
Hooks.on("targetToken", (user, token, targeted) => {
  if (user !== game.user || !targeted) return;
  return log().guard("mastery hint", () => engine.onTargetToken(user, token, targeted), { target: token?.name ?? null });
});
Hooks.on("combatTurnChange", (combat, prior, current) => log().guard("mastery turn change", () => engine.onTurnChange(combat, prior, current), { combatId: combat?.id }));
Hooks.on("updateWorldTime", worldTime => log().guard("mastery game clock", () => engine.onWorldTime(worldTime), { worldTime }));
Hooks.on("deleteCombat", combat => log().guard("mastery combat end", () => engine.onCombatEnd(combat), { combatId: combat?.id }));
Hooks.on("deleteCombatant", combatant => log().guard("mastery combatant removed", () => engine.onCombatantRemoved(combatant), { combatantId: combatant?.id }));

/* ---------- Weapon data and mastery counts ---------- */
// Each hook runs inside log().guard: a failure is logged with the weapon, mastery and actor, and Foundry carries on.
// guard calls the handler synchronously, so preCreate changes still land before the document is saved.
Hooks.on("preCreateItem", (item, data, options) => {
  if (item.type !== "weapon") return;
  return log().guard("preCreateItem", () => onPreCreateItem(item, data, options),
    { weapon: item.name, mastery: item._source?.system?.mastery || null, actor: item.parent?.name ?? null, actorUuid: item.parent?.uuid ?? null });
});
Hooks.on("preCreateActor", (actor, data, options) => {
  const weapons = (actor._source?.items ?? []).filter(i => i.type === "weapon");
  if (!weapons.length) return;
  return log().guard("preCreateActor", () => onPreCreateActor(actor, data, options),
    { weapon: weapons.map(i => i.name), mastery: weapons.map(i => i.system?.mastery || null), actor: actor.name });
});
Hooks.on("updateActor", (actor, changes) => {
  if (!foundry.utils.hasProperty(changes, KEY_PATH)) return;
  return log().guard("updateActor", () => onUpdateActor(actor, changes),
    { weapon: null, mastery: sourceKeys(actor), actor: actor.name, actorUuid: actor.uuid });
});

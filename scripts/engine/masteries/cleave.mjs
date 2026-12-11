// Cleave: a second melee attack against a creature next to the first target, once per turn.
import { log } from "../../diag.mjs";
import { MOD, esc, flag } from "../../shared.mjs";
import { lineText, turnKey } from "../rules.mjs";
import { savedPosition } from "../push.mjs";
import { engineActive } from "../core.mjs";
import { addLine } from "../lines.mjs";
import { askerFor, ask } from "../prompt.mjs";
import { extraAttackAs } from "../queries.mjs";

/** Grid distance in feet between two tokens, nearest squares (works for Large and bigger). */
function tokenDistance(scene, a, b) {
  const grid = scene.grid;
  // Saved positions: a token that just moved is still drawn partway along its path.
  const cells = t => (t.getOccupiedGridSpaceOffsets?.(savedPosition(t)) ?? [grid.getOffset(savedPosition(t))]).map(o => grid.getCenterPoint(o));
  let best = Infinity;
  for (const pa of cells(a)) for (const pb of cells(b)) best = Math.min(best, grid.measurePath([pa, pb]).distance);
  return best;
}

/** Token dispositions: FRIENDLY 1, NEUTRAL 0, HOSTILE -1 (SECRET -2 counts as not hostile). */
export const hostileTo = (a, b) => (a?.disposition === 1 && b?.disposition === -1) || (a?.disposition === -1 && b?.disposition === 1);

/** Can this user see the token's name? Mirrors the token's Display Name setting (CONST.TOKEN_DISPLAY_MODES). */
export function nameSeenBy(tok, user) {
  if (!user || user.isGM) return true;
  const mode = tok.displayName ?? 0;
  if (mode === 30 || mode === 50) return true; // HOVER, ALWAYS
  return mode !== 0 && !!tok.actor?.testUserPermission?.(user, "OWNER"); // CONTROL, OWNER_HOVER, OWNER
}

/**
 * Every other token on the scene, and whether Cleave can reach it: within 5 ft of the first target, within the
 * weapon's reach of the attacker, not hidden, not at 0 HP. `why` lists each reason a token is out.
 * Used by Cleave and by the cleave-check macro (api.cleaveCheck), so both explain the same rule.
 */
export function cleaveCheck(scene, attackerTok, targetTok, item) {
  const reach = item?.system?.properties?.has?.("rch") ? 10 : 5;
  const out = [];
  for (const t of scene?.tokens ?? []) {
    if (t.id === targetTok.id || t.id === attackerTok.id || !t.actor) continue;
    const toTarget = tokenDistance(scene, t, targetTok), toAttacker = tokenDistance(scene, t, attackerTok);
    const why = [];
    if (t.hidden) why.push("hidden");
    if ((t.actor.system?.attributes?.hp?.value ?? 1) <= 0) why.push("at 0 HP");
    if (toTarget > 5) why.push(`${toTarget} ft from the first target (more than 5)`);
    if (toAttacker > reach) why.push(`${toAttacker} ft from the attacker (reach ${reach})`);
    out.push({ token: t, ok: !why.length, why, toTarget, toAttacker, hostile: hostileTo(attackerTok, t) });
  }
  return out;
}

/** Cleave: second melee attack against a creature within 5 ft of the first and within reach. Once per turn. */
export async function applyCleave({ id, attackMessage, attacker, target, targetActor, item, stamp }) {
  const activity = attackMessage.getAssociatedActivity?.() ?? item.system?.activities?.find?.(a => a.type === "attack");
  const melee = activity?.attack?.type?.value === "melee" && !String(attackMessage.system?.mode ?? "").startsWith("thrown");
  if (!melee) return null;
  const key = turnKey(stamp);
  if (attacker.getFlag?.(MOD, "cleaveTurn") === key) {
    await addLine(attackMessage, { id, mastery: "cleave", status: "approved", applied: stamp, text: lineText("cleave", { used: true }) });
    return null;
  }
  const targetTok = target?.token ? await fromUuid(target.token) : null;
  const scene = targetTok?.parent;
  const attackerTok = scene?.tokens?.get(attackMessage.speaker?.token) ?? scene?.tokens?.find(t => t.actor?.uuid === attacker.uuid);
  if (!targetTok || !attackerTok) return null;
  const candidates = cleaveCheck(scene, attackerTok, targetTok, item).filter(c => c.ok).map(c => c.token);
  if (!candidates.length) return null;

  const asker = askerFor(attackMessage);
  const label = t => (nameSeenBy(t, asker) ? t.name : game.i18n.localize("WM5EAM.cleave.unknown"));
  let second = candidates[0];
  // PHB "you can": ask, unless the only creature in reach is hostile to the attacker.
  if (candidates.length > 1 || !hostileTo(attackerTok, second)) {
    const pick = await ask(asker, {
      title: game.i18n.localize("WM5EAM.cleave.title"),
      content: `<p>${game.i18n.localize("WM5EAM.cleave.hint")}</p>`,
      buttons: [...candidates.map((t, i) => ({ action: t.id, label: esc(label(t)), default: i === 0 && hostileTo(attackerTok, t) })), { action: "none", label: game.i18n.localize("WM5EAM.cleave.none"), default: !hostileTo(attackerTok, candidates[0]) }]
    });
    if (!pick || pick === "none") {
      if (pick === "none") await addLine(attackMessage, { id, mastery: "cleave", status: "approved", applied: stamp, text: "Cleave: not used." });
      return null;
    }
    second = candidates.find(t => t.id === pick) ?? second;
  }
  await attacker.setFlag(MOD, "cleaveTurn", key);
  const result = await extraAttackAs(asker, { activityUuid: activity.uuid, tokenUuid: second.uuid, extra: "cleave", fromId: attackMessage.id });
  await addLine(attackMessage, {
    id, mastery: "cleave", status: "applied", applied: stamp,
    text: lineText("cleave", { second: label(second) }),
    undo: { type: "messages", ids: [result?.usageId, result?.attackId].filter(Boolean), clearFlag: { actorUuid: attacker.uuid, key: "cleaveTurn" } }
  });
  log().info("cleave attack made", { messageId: attackMessage.id, second: second.name });
  return null;
}

const RECENT_ATTACKS = 50;

/**
 * Is this damage roll for a Cleave attack? The card it was rolled from decides: the clicked card, or the
 * originating message dnd5e names in the message config. With neither (rolled from the sheet or a macro),
 * the actor's latest attack card from the same activity decides.
 */
export function isCleaveDamage(config, messageConfig) {
  const ids = [
    config?.event?.target?.closest?.("[data-message-id]")?.dataset?.messageId,
    messageConfig?.data?.flags?.dnd5e?.originatingMessage,
    messageConfig?.data?.system?.originatingMessage,
    messageConfig?.data?.system?.origin
  ].map(v => (typeof v === "string" ? v : v?.id)).filter(Boolean);
  for (const id of ids) {
    const m = game.messages.get(id);
    if (m) return flag(m, "extra") === "cleave";
  }
  const activity = config?.subject?.uuid;
  if (!activity) return false;
  const last = game.messages.contents.slice(-RECENT_ATTACKS).findLast(m => m.type === "attack" && m._source?.system?.activity?.uuid === activity);
  return flag(last, "extra") === "cleave";
}

/** dnd5e.preRollDamageV2: the Cleave attack's damage adds the ability modifier only if it is negative. */
export function onPreRollDamage(config, dialog, messageConfig) {
  if (!engineActive() || !isCleaveDamage(config, messageConfig)) return;
  for (const roll of config.rolls ?? []) {
    if (!roll.base || !((roll.data?.mod ?? 0) > 0)) continue;
    roll.parts = (roll.parts ?? []).filter(p => p !== "@mod");
  }
}

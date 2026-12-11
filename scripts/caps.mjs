// Weapon mastery counts: the 2024 PHB cap per class level, the over-cap warning, and the GM's repair and undo.
import { log } from "./diag.mjs";
import { MOD, esc } from "./shared.mjs";
import { cfg } from "./weapons.mjs";

// 2024 PHB Weapon Mastery counts by class level (matches dnd5e 6.0.6 class advancements).
const CLASS_CAP = {
  barbarian: l => (l >= 10 ? 4 : l >= 4 ? 3 : 2),
  fighter: l => (l >= 16 ? 6 : l >= 10 ? 5 : l >= 4 ? 4 : 3),
  paladin: () => 2, ranger: () => 2, rogue: () => 2
};

// 2024 PHB classes. A class outside this list gets cap 0, which the GM has to confirm.
const PHB_CLASSES = new Set(["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "sorcerer", "warlock", "wizard"]);

// Highest single class (features of the same name don't stack) + 1 per Weapon Master feat.
export function masteryCap(actor) {
  if (actor?.type !== "character") return 0;
  let best = 0;
  for (const [id, cls] of Object.entries(actor.classes ?? {})) {
    if (!PHB_CLASSES.has(id)) {
      log().unclear(`unknown-class:${actor.id}:${id}`, `${actor.name}'s class "${id}" is not a 2024 PHB class; its weapon mastery count is taken as 0. The GM sets masteries by hand.`,
        { actor: actor.name, actorUuid: actor.uuid, class: id, weapon: null, mastery: null });
    }
    best = Math.max(best, CLASS_CAP[id]?.(cls.system?.levels ?? 0) ?? 0);
  }
  const feats = actor.items.filter(i => i.type === "feat" && i.name.trim().toLowerCase() === "weapon master").length;
  return best + feats;
}

// Masteries the player picked through dnd5e level-up (stored on the class item).
export function levelUpPicks(actor) {
  const picks = [];
  for (const cls of Object.values(actor.classes ?? {})) {
    for (const adv of cls.advancement?.byType?.Trait ?? []) {
      if (adv.configuration?.mode !== "mastery") continue;
      for (const k of adv.value?.chosen ?? []) picks.push(String(k).split(":").pop());
    }
  }
  return [...new Set(picks)];
}

export const sourceKeys = actor => actor._source?.system?.traits?.weaponProf?.mastery?.value ?? [];

// Over-cap warning: tell the GM when a character knows more weapon masteries than the PHB allows.
// Warns only; never changes data (level-up can update levels and picks in separate writes).
export const KEY_PATH = "system.traits.weaponProf.mastery.value";

function overCap(actor) {
  if (actor?.type !== "character") return null;
  const known = sourceKeys(actor);
  const cap = masteryCap(actor);
  return known.length > cap ? { known: known.length, cap } : null;
}

const warned = new Map();

function warnIfOverCap(actor) {
  if (!cfg.warn || !game.users.activeGM?.isSelf) return;
  const o = overCap(actor);
  const sig = o ? `${o.known}/${o.cap}` : null;
  if (!o || warned.get(actor.id) === sig) return;
  warned.set(actor.id, sig);
  const msg = `${actor.name} knows ${o.known} weapon masteries; the PHB allows ${o.cap}. Fix it in Configure Weapons, or run the repair.`;
  log().unclear(`over-cap:${actor.id}:${sig}`, msg, { actor: actor.name, actorUuid: actor.uuid, weapon: null, mastery: sourceKeys(actor), cap: o.cap });
  ui.notifications.warn(`WM5E Auto Masteries: ${msg}`);
  const html = `${esc(actor.name)} knows ${o.known} weapon masteries; the PHB allows ${o.cap}. Fix it in Configure Weapons, or run the repair.`;
  ChatMessage.implementation.create({ content: `<b>WM5E Auto Masteries</b><br>${html}`, whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id) });
}

export function onUpdateActor(actor, changes) {
  if (foundry.utils.hasProperty(changes, KEY_PATH)) warnIfOverCap(actor);
}

// Repair: trim each over-cap character to their PHB cap. Dry run unless apply is true.
// Keeps level-up picks first, then the remaining known masteries in their current order.
// Removed picks are saved in a flag so undoRepair() can put them back.
export async function repair({ apply = false, actors = null } = {}) {
  if (!game.user.isGM) return ui.notifications.warn("WM5E Auto Masteries: repair is GM only.");
  const list = (actors ?? game.actors.contents).filter(a => a.type === "character");
  const rows = [];
  for (const actor of list) {
    const known = sourceKeys(actor);
    const cap = masteryCap(actor);
    if (known.length <= cap) continue;
    const picks = levelUpPicks(actor).filter(k => known.includes(k));
    const keep = [...new Set([...picks, ...known])].slice(0, cap);
    const remove = known.filter(k => !keep.includes(k));
    if (picks.length < keep.length) {
      log().unclear(`repair-order:${actor.id}`,
        `${actor.name} has no level-up picks for ${keep.length - picks.length} of the ${cap} masteries kept, so the first ones in the list were kept. The GM or player confirms the choice in Configure Weapons.`,
        { actor: actor.name, actorUuid: actor.uuid, weapon: null, mastery: keep, removed: remove, levelUpPicks: picks });
    }
    rows.push({ actor, cap, keep, remove });
    if (apply) {
      await actor.update({
        [KEY_PATH]: keep,
        [`flags.${MOD}.repair`]: { removed: remove, at: Date.now(), version: game.modules.get(MOD)?.version }
      });
    }
  }
  const lines = rows.map(r => `${esc(r.actor.name)} (cap ${r.cap}): ${apply ? "removed" : "would remove"} ${esc(r.remove.join(", "))}${r.keep.length ? ` | keeps ${esc(r.keep.join(", "))}` : ""}`);
  await ChatMessage.implementation.create({
    whisper: [game.user.id],
    content: `<b>WM5E repair: ${apply ? "APPLIED" : "DRY RUN, nothing changed"}</b><br>`
      + (lines.length ? lines.join("<br>") : "Every character is within their PHB cap.")
      + (!apply && lines.length ? `<br>To apply: <code>await game.modules.get("${MOD}").api.repair({ apply: true })</code>` : "")
  });
  return rows.map(r => ({ name: r.actor.name, cap: r.cap, keep: r.keep, remove: r.remove }));
}

// Undo: restore masteries a repair removed.
export async function undoRepair({ actors = null } = {}) {
  if (!game.user.isGM) return ui.notifications.warn("WM5E Auto Masteries: undo is GM only.");
  const restored = [];
  for (const actor of (actors ?? game.actors.contents)) {
    const rec = actor.getFlag(MOD, "repair");
    if (!rec?.removed?.length) continue;
    const keys = [...new Set([...sourceKeys(actor), ...rec.removed])];
    await actor.update({ [KEY_PATH]: keys });
    await actor.unsetFlag(MOD, "repair");
    restored.push(`${esc(actor.name)}: ${esc(rec.removed.join(", "))}`);
  }
  await ChatMessage.implementation.create({
    whisper: [game.user.id],
    content: `<b>WM5E undo repair</b><br>${restored.length ? restored.join("<br>") : "Nothing to restore."}`
  });
  return restored;
}

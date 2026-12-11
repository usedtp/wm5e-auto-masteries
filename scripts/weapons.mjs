// Weapon data: each weapon's 2024 PHB mastery and base item, its description note, and the GM sweep.
// Design for low load: no compendium document loads, changes applied in preCreate hooks (no second write), writes only on real diffs.
import { log } from "./diag.mjs";
import { MOD, esc } from "./shared.mjs";

export const PACK = "dnd5e.content24";

// 2024 PHB Mastery column, keyed by dnd5e 6.0.6 CONFIG.DND5E.weaponIds keys.
const PHB = Object.freeze({
  club: "slow", dagger: "nick", greatclub: "push", handaxe: "vex", javelin: "slow",
  lighthammer: "nick", mace: "sap", quarterstaff: "topple", sickle: "nick", spear: "sap",
  dart: "vex", lightcrossbow: "slow", shortbow: "vex", sling: "slow",
  battleaxe: "topple", flail: "sap", glaive: "graze", greataxe: "cleave", greatsword: "graze",
  halberd: "cleave", lance: "topple", longsword: "sap", maul: "topple", morningstar: "sap",
  pike: "push", rapier: "vex", scimitar: "nick", shortsword: "vex", trident: "topple",
  warhammer: "push", warpick: "sap", whip: "slow",
  blowgun: "vex", handcrossbow: "vex", heavycrossbow: "push", longbow: "slow", musket: "slow", pistol: "vex"
});

// Weapons that have no mastery in the 2024 PHB by design (the Net is Adventuring Gear there). No GM note for these.
const NO_PHB_MASTERY = new Set(["net"]);

const WEAPON_CATS = new Set(["simpleM", "simpleR", "martialM", "martialR"]);

const BLOCK = /<section data-wm5e-mastery[^>]*>[\s\S]*?<\/section>/g;

// Fallback text, paraphrased from the PHB. Used only if the system's rules pack is missing.
const TEXT = {
  cleave: "After a melee hit, you can attack a second creature within 5 ft of the first and within your reach. Its damage leaves out your ability modifier unless that modifier is negative. Once per turn.",
  graze: "On a miss, the target still takes damage equal to the ability modifier you attacked with, in the weapon's damage type.",
  nick: "The extra attack from the Light property can be made as part of the Attack action instead of as a Bonus Action. Once per turn.",
  push: "On a hit, you can push a Large or smaller target up to 10 ft straight away from you.",
  sap: "On a hit, the target has Disadvantage on its next attack roll before the start of your next turn.",
  slow: "On a hit that deals damage, the target's Speed drops by 10 ft until the start of your next turn. Multiple Slow hits do not stack past 10 ft.",
  topple: "On a hit, the target makes a Constitution save (DC 8 + your attack ability modifier + your Proficiency Bonus) or falls Prone.",
  vex: "On a hit that deals damage, you have Advantage on your next attack roll against that target before the end of your next turn."
};

// Settings cached in memory; read once at ready and on change.
export const cfg = { desc: true, infer: true, warn: true, link: true };

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The weapon key a name names, matching whole words: "Light Hammer +1" is lighthammer, "Spiked Chain" is nothing
 * (not pike). Words may be joined ("Great Club" is greatclub, which wins over club). Two different weapons in one
 * name is a guess the module does not make: logged as unclear, no key.
 */
function nameKey(name) {
  const words = String(name ?? "").toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const spans = [];
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j <= Math.min(words.length, i + 3); j++) {
      const key = words.slice(i, j).join("");
      if (PHB[key]) spans.push({ key, i, j });
    }
  }
  const keys = [...new Set(spans.filter(a => !spans.some(b => b !== a && b.i <= a.i && b.j >= a.j && b.j - b.i > a.j - a.i)).map(s => s.key))];
  if (keys.length > 1) {
    log().unclear(`ambiguous-name:${name}`, `"${name}" names more than one weapon (${keys.join(", ")}), so no base item was guessed. The GM sets Base Item on the weapon.`, { weapon: name, mastery: null, keys });
    return null;
  }
  return keys[0] ?? null;
}

function blockFor(m) {
  const ref = cfg.link ? CONFIG.DND5E.weaponMasteries[m]?.reference : null;
  const body = ref ? `Mastery: @UUID[${ref}]{${cap(m)}}` : `<strong>Mastery: ${cap(m)}.</strong> ${TEXT[m] ?? ""}`;
  return `<section data-wm5e-mastery="${m}"><p>${body}</p></section>`;
}

// Returns the new description, or null when no change is needed.
// Compares by content, not exact string, so HTML normalization on save never causes rewrites.
function nextDescription(html, m) {
  html ??= "";
  const blocks = html.match(BLOCK) ?? [];
  if (!m) return blocks.length ? html.replace(BLOCK, "").trimEnd() : null;
  if (blocks.length === 1 && blocks[0].includes(`data-wm5e-mastery="${m}"`)) {
    const ref = CONFIG.DND5E.weaponMasteries[m]?.reference;
    const linked = blocks[0].includes("@UUID[");
    if (cfg.link ? (ref && blocks[0].includes(ref)) : !linked) return null;
  }
  return `${html.replace(BLOCK, "").trimEnd()}${blockFor(m)}`;
}

// Pure planner over item source data. Returns flat changes (or null), the base key and mastery.
export function planItem(src) {
  const sys = src?.system ?? {};
  const cat = sys.type?.value;
  let base = sys.type?.baseItem || "";
  let mastery = sys.mastery || "";
  if (!base && !WEAPON_CATS.has(cat)) return { changes: null, base, mastery, weapon: false };

  const changes = {};
  const guess = base ? null : nameKey(src.name);
  if (!base && guess && cfg.infer) { base = guess; changes["system.type.baseItem"] = guess; }
  if (!mastery) {
    const m = PHB[base] ?? PHB[guess];
    if (m && CONFIG.DND5E.weaponMasteries[m]) { mastery = m; changes["system.mastery"] = m; }
  }
  if (cfg.desc) {
    const d = nextDescription(sys.description?.value, mastery);
    if (d !== null) changes["system.description.value"] = d;
  }
  for (const _ in changes) return { changes, base, mastery, weapon: true };
  return { changes: null, base, mastery, weapon: true };
}

/**
 * A weapon the module cannot finish on its own: no PHB mastery for it (homebrew), or a player character's weapon
 * with no base item, which dnd5e needs before the mastery can be used. The GM or player sets it by hand.
 */
function noteManual(src, p, actor) {
  if (!p.weapon) return;
  const data = { weapon: src?.name, mastery: p.mastery || null, actor: actor?.name ?? null, actorUuid: actor?.uuid ?? null, baseItem: p.base || null };
  if (!p.mastery) {
    const key = String(p.base || src?.name || "").toLowerCase().replace(/\s*\+\d+$/, "").replace(/[^a-z]/g, "");
    if (NO_PHB_MASTERY.has(key)) return;
    log().unclear(`no-mastery:${actor?.id ?? "world"}:${src?.name}`,
      `${src?.name} has no 2024 PHB mastery to apply (no matching base item or name). The GM sets Mastery on the item by hand.`, data);
  } else if (!p.base && actor?.type === "character") {
    log().unclear(`no-base:${actor.id}:${src?.name}`,
      `${actor.name}'s ${src?.name} has mastery ${p.mastery} but no base item, so dnd5e will not offer it. The GM sets Base Item on the weapon.`, data);
  }
}

// New world or sidebar weapon: fix data before it is written. No extra database write.
export function onPreCreateItem(item, data, options) {
  if (item.type !== "weapon" || options.pack) return;
  const p = planItem(item._source);
  if (p.changes) item.updateSource(foundry.utils.expandObject(p.changes));
  noteManual(item._source, p, item.parent);
}

// New actor with weapons already on it (compendium drag, import, duplicate): fix weapon data in one pass.
export function onPreCreateActor(actor, data, options) {
  if (options.pack) return;
  const items = actor._source.items ?? [];
  let touched = false;
  const next = items.map(src => {
    if (src.type !== "weapon") return src;
    const p = planItem(src);
    noteManual(src, p, actor);
    if (!p.changes) return src;
    touched = true;
    return foundry.utils.mergeObject(foundry.utils.deepClone(src), foundry.utils.expandObject(p.changes));
  });
  if (touched) actor.updateSource({ items: next });
}

// One actor: write only what differs. Never changes known masteries.
export async function processActor(actor, report) {
  const weapons = actor.itemTypes?.weapon;
  if (!weapons?.length) return;
  const updates = [];
  for (const item of weapons) {
    const p = planItem(item._source);
    if (p.changes) updates.push({ _id: item.id, ...p.changes });
    if (p.weapon && !p.mastery) report?.manual.push(`${esc(actor.name)}: ${esc(item.name)}`);
    noteManual(item._source, p, actor);
  }
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  if (report && updates.length) {
    report.actors++;
    report.items += updates.length;
  }
}

// GM sweep. Base actors and world items by default; unlinked scene tokens on request.
export async function sweep({ scenes = false } = {}) {
  if (!game.user.isGM) return ui.notifications.warn("WM5E Auto Masteries: the sweep is GM only.");
  const report = { actors: 0, items: 0, world: 0, manual: [] };
  for (const actor of game.actors) await processActor(actor, report);
  if (scenes) {
    for (const scene of game.scenes) {
      for (const t of scene.tokens) if (!t.actorLink && t.actor) await processActor(t.actor, report);
    }
  }
  const worldUpdates = [];
  for (const item of game.items) {
    if (item.type !== "weapon") continue;
    const { changes } = planItem(item._source);
    if (changes) worldUpdates.push({ _id: item.id, ...changes });
  }
  if (worldUpdates.length) await Item.implementation.updateDocuments(worldUpdates);
  report.world = worldUpdates.length;

  const manual = report.manual.length
    ? `<details><summary>${report.manual.length} weapon${report.manual.length === 1 ? "" : "s"} need${report.manual.length === 1 ? "s" : ""} manual setup</summary>${report.manual.join("<br>")}</details>`
    : "No weapons need manual setup.";
  await ChatMessage.implementation.create({
    content: `<b>WM5E Auto Masteries sweep</b><br>Actors changed: ${report.actors}<br>`
      + `Actor weapons changed: ${report.items}<br>World items changed: ${report.world}<br>${manual}`,
    whisper: [game.user.id]
  });
  return report;
}

/** Settings for weapon data; the values are cached in cfg. */
export function registerWeaponSettings() {
  for (const key of ["desc", "infer", "warn"]) {
    game.settings.register(MOD, key, {
      name: `WM5EAM.${key}.name`, hint: `WM5EAM.${key}.hint`,
      scope: "world", config: true, type: Boolean, default: true,
      onChange: v => { cfg[key] = v; }
    });
  }
}

/** Read the cached settings once the world is ready. */
export function loadWeaponSettings() {
  for (const key of ["desc", "infer", "warn"]) cfg[key] = game.settings.get(MOD, key);
  cfg.link = game.packs.has(PACK);
}

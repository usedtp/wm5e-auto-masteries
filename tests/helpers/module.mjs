// The whole module (scripts/main.mjs) loaded on the shared test kit v2, for tests of hook wiring, weapon data,
// mastery counts, settings and the logger. Engine tests use world.mjs instead.
//   const env = await loadModule();             // init, setup and ready have run; env.api is the module api
//   const actor = env.actor({ type: "character", items: [weapon("Halberd", "martialM")] });
// main.mjs registers its hooks once per process, so a file loads the module once and each test builds its own
// actors and items.
import fs from "node:fs";
import { installWorld, Actor, Item, Collection } from "usedtp-logger/test-kit";

export const MOD = "wm5e-auto-masteries";
export const MASTERIES = JSON.parse(fs.readFileSync(new URL("../fixtures/masteries.json", import.meta.url)));

const define = (C, props) => {
  for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(props))) Object.defineProperty(C.prototype, k, { ...d, configurable: true });
};

// KIT-GAP: dnd5e and Foundry data-model parts the kit does not model.
//  - _source and updateSource (what a preCreate hook changes). Here _source is a data copy (toObject()).
//  - Actor.itemTypes and Actor.classes (keyed by class identifier), Item.identifier and Item.advancement.byType.
define(Item, {
  get _source() { return this.toObject(); },
  updateSource(changes) { foundry.utils.mergeObject(this, foundry.utils.expandObject(changes)); return changes; },
  get identifier() { return this.system?.identifier; },
  get advancement() { return { byType: { Trait: this.system?.advancement ?? [] } }; }
});
define(Actor, {
  get _source() { return this.toObject(); },
  updateSource(changes) {
    const { items, ...rest } = foundry.utils.expandObject(changes);
    foundry.utils.mergeObject(this, rest);
    if (items) this.items = new Collection(items.map(d => [d._id, new Item(d, { parent: this })]));
    return changes;
  },
  get itemTypes() {
    const out = {};
    for (const it of this.items) (out[it.type] ??= []).push(it);
    out.weapon ??= []; out.class ??= [];
    return out;
  },
  get classes() { return Object.fromEntries((this.itemTypes.class).map(c => [c.identifier, c])); }
});

/**
 * Installs the kit world, the KIT-GAP parts and the module, and runs init, setup and ready.
 * @param {object} [o]
 * @param {string} [o.me] game.user id: "gm" (default) or "p1"
 * @param {Record<string, any>} [o.settings] this module's setting values, by key (set before ready)
 * @param {Record<string, object>} [o.modules] extra module entries (wm5e, table-rules, ...)
 * @param {() => void} [o.beforeInit] runs after the world is installed, before main.mjs loads (other modules' settings)
 */
export async function loadModule(o = {}) {
  const env = installWorld({
    users: [{ id: "gm", name: "GM", isGM: true }, { id: "p1", name: "Player" }],
    me: o.me ?? "gm",
    modules: { [MOD]: { id: MOD, active: true }, ...o.modules }
  });
  // KIT-GAP: game.settings.settings (the registered definitions) and onChange on set, as Foundry has them.
  const defs = new Map();
  const { register, set } = game.settings;
  game.settings.settings = defs;
  game.settings.register = (m, k, def = {}) => { defs.set(`${m}.${k}`, def); register(m, k, def); };
  env.settingWrites = [];
  game.settings.set = async (m, k, v) => { env.settingWrites.push({ key: `${m}.${k}`, value: v }); await set(m, k, v); await defs.get(`${m}.${k}`)?.onChange?.(v); return v; };
  // KIT-GAP: User.isSelf and User.isActiveGM, and ChatMessage.getWhisperRecipients("GM").
  for (const u of game.users.contents) {
    Object.defineProperty(u, "isSelf", { get() { return game.user === this; }, configurable: true });
    Object.defineProperty(u, "isActiveGM", { get() { return game.users.activeGM === this; }, configurable: true });
  }
  ChatMessage.getWhisperRecipients = () => game.users.filter(u => u.isGM);
  // KIT-GAP: compendium packs and the dnd5e config the module reads.
  game.packs = { has: p => p === "dnd5e.content24", get: () => undefined };
  CONFIG.DND5E = { weaponMasteries: MASTERIES, damageTypes: { slashing: { label: "Slashing" } } };
  // KIT-GAP: DialogV2.prompt answers env.dialogAnswer; document.createElement makes a minimal element (El).
  env.dialogAnswer = null;
  foundry.applications ??= {};
  foundry.applications.api = { ...foundry.applications.api, DialogV2: { prompt: async () => env.dialogAnswer } };
  globalThis.document ??= { createElement: t => new El(t) };
  o.beforeInit?.(env);

  await import("../../scripts/main.mjs");
  Hooks.callAll("init");
  for (const [k, v] of Object.entries(o.settings ?? {})) env.store.set(`${MOD}.${k}`, v);
  Hooks.callAll("setup");
  Hooks.callAll("ready");
  await env.settle();
  env.api = game.modules.get(MOD).api;
  env.unclear = prefix => env.logged.filter(e => e.category === "unclear-auto" && String(e.key).startsWith(prefix));
  env.errors = label => env.logged.filter(e => e.level === "error" && String(e.msg).includes(label));
  return env;
}

/** KIT-GAP: just enough DOM element for chat card bars: append, addEventListener, querySelector by class. */
export class El {
  constructor(tag) { this.tag = tag; this.children = []; this.className = ""; this.textContent = ""; this.listeners = {}; }
  append(...c) { this.children.push(...c); }
  addEventListener(n, f) { this.listeners[n] = f; }
  querySelector(sel) {
    const cls = sel.replace(/^\./, "");
    for (const c of this.children) {
      if (c.className === cls) return c;
      const d = c.querySelector?.(sel); if (d) return d;
    }
    return null;
  }
}

/** Weapon item data. */
export const weapon = (name, cat, base = "", mastery = "", desc = "", _id) =>
  ({ ...(_id ? { _id } : {}), name, type: "weapon", system: { type: { value: cat, baseItem: base }, mastery, description: { value: desc } } });

/** Class item data; chosen: masteries picked at level-up (dnd5e Trait advancement). */
export const cls = (id, levels, chosen = []) => ({
  name: id, type: "class",
  system: { identifier: id, levels, advancement: chosen.length ? [{ configuration: { mode: "mastery" }, value: { chosen: chosen.map(k => `weapon:mar:${k}`) } }] : [] }
});

/**
 * An actor that is not yet created, as a preCreateActor hook sees it (not in game.actors).
 * Embedded items keep their _id or get one.
 */
export function draftActor({ items = [], ...data }) {
  const a = new Actor({ system: {}, ...data });
  a._id = foundry.utils.randomID();
  for (const d of items) {
    const it = new Item(d, { parent: a });
    it._id ??= foundry.utils.randomID();
    a.items.set(it.id, it);
  }
  return a;
}

/** An item that is not yet created, as a preCreateItem hook sees it. */
export function draftItem(data, parent = null) {
  const it = new Item(data, { parent });
  it._id ??= foundry.utils.randomID();
  return it;
}

// Weapon data (2024 PHB Mastery column): base item and mastery inferred from the name, the description note,
// natural attacks left alone, and the GM sweep. On the shared kit through tests/helpers/module.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { loadModule, MOD, MASTERIES, weapon as w, draftActor, draftItem } from "./helpers/module.mjs";

const env = await loadModule();
const { api } = env;
const REF = MASTERIES.push.reference;
const v12 = `<p>x</p><section data-wm5e-mastery="push"><p>Mastery: @UUID[${REF}]{Push}</p></section>`;

test("a new weapon with no base item gets its base item, mastery and the mastery link before it is saved", () => {
  const it = draftItem(w("Greatclub", "simpleM"));
  Hooks.call("preCreateItem", it, it.toObject(), {}, "gm");
  assert.equal(it.system.type.baseItem, "greatclub");
  assert.equal(it.system.mastery, "push");
  assert.ok(it.system.description.value.includes(REF));
  assert.equal(api.planItem(it._source).changes, null, "planning again changes nothing");
});

test("natural attacks are left alone", () => {
  assert.equal(api.planItem(w("Bite", "natural")).changes, null);
  assert.equal(api.planItem(w("Unarmed Strike", "natural")).changes, null);
});

test("description note: the current block is kept, an old text block is upgraded, duplicates collapse, reformatted HTML is not rewritten", () => {
  assert.equal(api.planItem(w("Greatclub", "simpleM", "greatclub", "push", v12)).changes, null);
  const v11 = `<p>x</p><section data-wm5e-mastery="push"><p><strong>Mastery: Push.</strong> text</p></section>`;
  const up = api.planItem(w("Greatclub", "simpleM", "greatclub", "push", v11)).changes?.["system.description.value"];
  assert.ok(up?.includes(REF) && !up.includes("<strong>"));
  const dup = api.planItem(w("Greatclub", "simpleM", "greatclub", "push", v12 + v12.slice(8))).changes?.["system.description.value"];
  assert.equal((dup.match(/data-wm5e-mastery/g) ?? []).length, 1);
  const norm = `<p>x</p>\n<section data-wm5e-mastery="push">\n  <p>Mastery: @UUID[${REF}]{Push}</p>\n</section>`;
  assert.equal(api.planItem(w("Greatclub", "simpleM", "greatclub", "push", norm)).changes, null);
});

test("a mastery already set on the weapon is kept", () => {
  assert.equal(api.planItem(w("Club", "simpleM", "club", "sap")).changes?.["system.mastery"], undefined);
});

test("a homebrew weapon with no PHB match stays unresolved", () => {
  const p = api.planItem(w("Psychic Blade", "simpleM"));
  assert.ok(p.weapon && !p.mastery);
  assert.equal(p.changes, null);
});

test("an item created in a compendium is skipped", () => {
  const it = draftItem(w("Mace", "simpleM"));
  Hooks.call("preCreateItem", it, it.toObject(), { pack: "world.x" }, "gm");
  assert.ok(!it.system.mastery);
});

test("a new character gets weapon data but no mastery keys (keys come from dnd5e level-up)", () => {
  const pc = draftActor({ name: "New Fighter", type: "character", items: [w("Halberd", "martialM", "halberd"), w("Handaxe", "simpleM"), { name: "Rope", type: "loot", system: {} }] });
  Hooks.call("preCreateActor", pc, pc.toObject(), {}, "gm");
  const [halberd, handaxe, rope] = pc._source.items;
  assert.ok(!pc.system.traits);
  assert.equal(halberd.system.mastery, "cleave");
  assert.equal(handaxe.system.mastery, "vex");
  assert.equal(rope.type, "loot");
});

test("a new NPC gets weapon data and no keys", () => {
  const npc = draftActor({ name: "Ogre", type: "npc", items: [w("Greatclub", "simpleM"), w("Javelin", "simpleM")] });
  Hooks.call("preCreateActor", npc, npc.toObject(), {}, "gm");
  assert.ok(!npc.system.traits);
  assert.equal(npc._source.items[1].system.mastery, "slow");
});

test("sweep fixes actors and world items, lists homebrew weapons, and a second sweep writes nothing", async () => {
  env.actor({ name: "Bandit", type: "npc", items: [w("Scimitar", "martialM"), w("Light Crossbow", "simpleR"), w("Bite", "natural")] });
  env.actor({ name: "Wolf", type: "npc", items: [w("Bite", "natural")] });
  env.actor({ name: "Test Knight", type: "character", items: [w("Longsword", "martialM", "longsword", "sap", v12), w("Psychic Blade", "simpleM")] });
  env.item(null, w("Warhammer", "martialM"));
  const r1 = await api.sweep();
  assert.deepEqual({ actors: r1.actors, items: r1.items, world: r1.world, manual: r1.manual.length }, { actors: 2, items: 3, world: 1, manual: 1 });
  assert.match(env.messages.contents.at(-1).content, /1 weapon needs manual setup/);
  const writes = env.updates.length;
  const r2 = await api.sweep();
  assert.equal(env.updates.length, writes, "no writes");
  assert.equal(r2.actors, 0);
  assert.equal(r2.world, 0);
});

test("weapon names match whole words: no substring guesses, joined words count, two weapons in one name is no guess", () => {
  const base = (n, cat = "martialM") => api.planItem(w(n, cat)).base;
  assert.equal(base("Spiked Chain"), "", "not a pike");
  assert.equal(base("Spiked Gauntlet"), "");
  assert.equal(base("Great Club", "simpleM"), "greatclub");
  assert.equal(base("Light Hammer +1", "simpleM"), "lighthammer");
  assert.equal(base("War Pick"), "warpick");
  assert.equal(base("Dagger of Venom", "simpleM"), "dagger");
  assert.equal(base("Short Sword"), "shortsword");
  assert.equal(base("Spear and Dagger", "simpleM"), "");
});

test("with the description setting off, no description is written", async () => {
  await game.settings.set(MOD, "desc", false);
  try {
    assert.equal(api.planItem(w("Pike", "martialM")).changes["system.description.value"], undefined);
  } finally { await game.settings.set(MOD, "desc", true); }
});

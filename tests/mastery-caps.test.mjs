// Weapon Mastery counts (2024 PHB class tables): caps by class and level, no keys granted on create, the over-cap
// warning, and the GM repair with undo. On the shared kit through tests/helpers/module.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { loadModule, MOD, weapon as w, cls, draftActor } from "./helpers/module.mjs";

const env = await loadModule();
const { api } = env;
const KEYS = "system.traits.weaponProf.mastery.value";
const feat = name => ({ name, type: "feat", system: {} });
const pc = (name, items, known = []) => env.actor({ name, type: "character", system: { traits: { weaponProf: { mastery: { value: known } } } }, items });
const known = actor => actor._source.system.traits.weaponProf.mastery.value;
const cap = items => api.masteryCap(draftActor({ name: "x", type: "character", items }));

test("caps (PHB): wizard 0; fighter 3 at level 1, then 4, 5, 6; barbarian 2, 3, 4", () => {
  assert.equal(cap([cls("wizard", 1)]), 0);
  assert.equal(cap([cls("fighter", 1)]), 3);
  assert.deepEqual([4, 10, 16].map(l => cap([cls("fighter", l)])), [4, 5, 6]);
  assert.deepEqual([3, 4, 10].map(l => cap([cls("barbarian", l)])), [2, 3, 4]);
});

test("caps (PHB): paladin, ranger and rogue have 2; a multiclass uses the highest class only", () => {
  assert.equal(cap([cls("paladin", 20)]), 2);
  assert.equal(cap([cls("ranger", 5)]), 2);
  assert.equal(cap([cls("rogue", 9)]), 2);
  assert.equal(cap([cls("fighter", 1), cls("rogue", 3)]), 3);
});

test("caps (PHB): the Weapon Master feat adds 1, also to a class with none; NPCs have 0", () => {
  assert.equal(cap([cls("fighter", 4), feat("Weapon Master")]), 5);
  assert.equal(cap([cls("wizard", 5), feat("Weapon Master")]), 1);
  assert.equal(api.masteryCap(draftActor({ name: "Ogre", type: "npc" })), 0);
});

test("a new character gets weapon data but no mastery keys, and no createItem hook grants any", () => {
  const created = draftActor({ name: "New", type: "character", items: [w("Halberd", "martialM"), cls("fighter", 1)] });
  Hooks.call("preCreateActor", created, created.toObject(), {}, "gm");
  assert.equal(created._source.items[0].system.mastery, "cleave");
  assert.ok(!created.system.traits);
  assert.ok(![...env.hooks.values()].some(h => h.name === "createItem"));
});

test("over the cap: the GM is warned once per state", async () => {
  const wiz = pc("Test Wizard", [cls("wizard", 1), w("Staff", "simpleM", "quarterstaff", "topple")]);
  await wiz.update({ [KEYS]: ["quarterstaff"] });
  await env.settle();
  const warns = () => env.notes.filter(n => n.type === "warning" && n.message.includes("Test Wizard") && n.message.includes("allows 0"));
  assert.equal(warns().length, 1);
  await wiz.update({ [KEYS]: [] });
  await wiz.update({ [KEYS]: ["quarterstaff"] });
  await env.settle();
  assert.equal(warns().length, 1, "no second warning for the same state");
});

test("repair: a dry run writes nothing; apply keeps level-up picks first; undo restores", async () => {
  for (const a of game.actors.contents) game.actors.delete(a.id); // only this test's actors
  const fighter = pc("Test Fighter", [cls("fighter", 1, ["longsword", "shortbow"])], ["dagger", "longsword", "handaxe", "shortbow", "rapier"]);
  const wiz = pc("Test Wizard", [cls("wizard", 1)], ["quarterstaff"]);
  pc("Test Rogue", [cls("rogue", 2)], ["dagger", "rapier"]);

  const writes = env.updates.length;
  const dry = await api.repair();
  assert.equal(env.updates.length, writes, "dry run writes nothing");
  const fr = dry.find(r => r.name === "Test Fighter");
  assert.deepEqual(fr.keep, ["longsword", "shortbow", "dagger"]);
  assert.deepEqual(fr.remove, ["handaxe", "rapier"]);
  assert.deepEqual(dry.find(r => r.name === "Test Wizard")?.remove, ["quarterstaff"]);
  assert.ok(!dry.find(r => r.name === "Test Rogue"), "within the cap: untouched");

  await api.repair({ apply: true });
  assert.deepEqual(known(fighter), ["longsword", "shortbow", "dagger"]);
  assert.deepEqual(known(wiz), []);
  assert.deepEqual(fighter.getFlag(MOD, "repair")?.removed, ["handaxe", "rapier"]);
  assert.equal((await api.repair()).length, 0, "a second dry run is clean");

  await api.undoRepair();
  assert.equal(known(fighter).length, 5);
  assert.equal(fighter.getFlag(MOD, "repair"), undefined);
  assert.deepEqual(known(wiz), ["quarterstaff"]);
});

test("sweep never touches known masteries", async () => {
  const fighter = pc("Test Fighter 2", [cls("fighter", 1), w("Longsword", "martialM")], ["longsword", "dagger"]);
  const before = JSON.stringify(fighter.system.traits);
  await api.sweep();
  assert.equal(JSON.stringify(fighter.system.traits), before);
});

test("caps (PHB) at levels 1, 5, 11 and 20 for every class", () => {
  const at = id => [1, 5, 11, 20].map(l => cap([cls(id, l)]));
  assert.deepEqual(at("fighter"), [3, 4, 5, 6]);
  assert.deepEqual(at("barbarian"), [2, 3, 4, 4]);
  for (const id of ["paladin", "ranger", "rogue"]) assert.deepEqual(at(id), [2, 2, 2, 2], id);
  for (const id of ["bard", "cleric", "druid", "monk", "sorcerer", "warlock", "wizard"]) assert.deepEqual(at(id), [0, 0, 0, 0], id);
});

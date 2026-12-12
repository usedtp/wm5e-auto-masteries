// Logging through usedtp Logger: registration, guarded hooks, "unclear" cases, and no stray console calls.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadModule, MOD, weapon as w, cls, draftActor, draftItem } from "./helpers/module.mjs";

const KEYS = "system.traits.weaponProf.mastery.value";
const env = await loadModule({
  modules: { wm5e: { id: "wm5e", active: true, version: "14.605.1" } },
  beforeInit: () => game.settings.register("wm5e", "autoMasteries", { scope: "user", config: true, default: false })
});
const api = env.api;
const fighter = draftActor({ name: "Test Fighter", type: "character" });
const create = (data, parent = fighter) => { const it = draftItem(data, parent); Hooks.call("preCreateItem", it, it.toObject(), {}, "gm"); return it; };
const pc = (name, items, known = []) => env.actor({ name, type: "character", system: { traits: { weaponProf: { mastery: { value: known } } } }, items });
const since = n => env.logged.slice(n);

test("registers with usedtp Logger under its title and logs ready", () => {
  assert.equal(env.loggerFor(MOD).title, "WM5E Auto Masteries");
  assert.ok(env.logged.some(e => e.module === MOD && e.level === "info" && e.msg === "ready"));
});

test("api.log returns the module's logger", () => {
  assert.equal(api.log(), env.loggerFor(MOD));
});

test("a guarded preCreateItem still changes the item before the hook returns", () => {
  assert.equal(create(w("Greatclub", "simpleM")).system.mastery, "push");
});

test("a preCreateItem failure is logged with weapon, mastery and actor, and does not escape", async () => {
  const it = draftItem(w("Mace", "simpleM"), fighter);
  it.updateSource = () => { throw new Error("boom"); };
  Hooks.call("preCreateItem", it, it.toObject(), {}, "gm");
  await env.settle();
  const e = env.errors("preCreateItem failed").at(-1);
  assert.ok(e);
  assert.equal(e.data.weapon, "Mace");
  assert.equal(e.data.actor, "Test Fighter");
  assert.ok("mastery" in e.data);
});

test("unclear: a weapon with no PHB mastery", () => {
  create(w("Psychic Blade", "simpleM"));
  const u = env.unclear("no-mastery:").at(-1);
  assert.equal(u?.data.weapon, "Psychic Blade");
  assert.equal(u.data.mastery, null);
  assert.equal(u.data.actor, "Test Fighter");
});

test("no unclear note for a Net (the 2024 PHB gives it no mastery)", () => {
  const n = env.logged.length;
  create(w("Net +2", "martialR", "net"));
  create(w("Net", "martialR"));
  assert.ok(!since(n).some(e => String(e.key).startsWith("no-mastery:")));
});

test("unclear: a character's weapon with a mastery and no base item", () => {
  create(w("Odd Blade", "martialM", "", "vex"));
  const u = env.unclear("no-base:").at(-1);
  assert.equal(u?.data.weapon, "Odd Blade");
  assert.equal(u.data.mastery, "vex");
});

test("no base-item note for an NPC's weapon", () => {
  const n = env.logged.length;
  create(w("Odd Blade", "martialM", "", "vex"), draftActor({ name: "Bandit", type: "npc" }));
  assert.ok(!since(n).some(e => String(e.key).startsWith("no-base:")));
});

test("unclear: a class outside the 2024 PHB counts as 0", () => {
  const a = draftActor({ name: "Tinker", type: "character", items: [cls("artificer", 3)] });
  assert.equal(api.masteryCap(a), 0);
  assert.equal(env.unclear(`unknown-class:${a.id}:artificer`).length, 1);
});

test("a PHB class with no mastery is not unclear", () => {
  const n = env.logged.length;
  api.masteryCap(draftActor({ name: "Mage", type: "character", items: [cls("wizard", 3)] }));
  assert.ok(!since(n).some(e => e.category === "unclear-auto"));
});

test("unclear: over the PHB limit", async () => {
  const a = pc("Overreach", [cls("wizard", 1)]);
  await a.update({ [KEYS]: ["quarterstaff"] });
  await env.settle();
  const u = env.unclear(`over-cap:${a.id}`).at(-1);
  assert.ok(Array.isArray(u?.data.mastery));
  assert.equal(u.data.actor, "Overreach");
});

test("unclear: repair has to choose by list order without level-up picks", async () => {
  const a = pc("Picker", [cls("fighter", 1)], ["dagger", "longsword", "handaxe", "rapier"]);
  const dry = await api.repair({ actors: [a] });
  assert.deepEqual(dry?.[0]?.remove, ["rapier"]);
  assert.equal(env.unclear(`repair-order:${a.id}`).length, 1);
});

test("a failure to set the auto-trigger is logged through the guard", async t => {
  env.store.set("wm5e.autoMasteries", true);
  const set = game.settings.set;
  game.settings.set = async (m, k, v) => { if (m === "wm5e") throw new Error("permission denied"); return set(m, k, v); };
  t.after(() => { game.settings.set = set; });
  await game.settings.set(MOD, "autoTrigger", "off"); // onChange applies it
  await env.settle();
  assert.ok(env.errors("set auto-trigger failed").length);
});

test("unclear: Automated Masteries 5e without its auto-trigger setting", async () => {
  game.settings.settings.delete("wm5e.autoMasteries");
  await game.settings.set(MOD, "autoTrigger", "on");
  await env.settle();
  assert.ok(env.unclear("autotrigger-setting-missing").length);
});

test("a sweep failure is logged, not thrown", async t => {
  const actors = game.actors;
  game.actors = { [Symbol.iterator]: () => { throw new Error("actors unavailable"); }, get contents() { throw new Error("actors unavailable"); } };
  t.after(() => { game.actors = actors; });
  assert.equal(await api.sweep(), undefined);
  assert.ok(env.errors("sweep failed").length);
});

// A source check like the diag.mjs one: logging goes through usedtp Logger, so console.* stays in diag.mjs.
test("console.* appears only in diag.mjs", () => {
  const stray = [];
  for (const dir of ["scripts", "macros"]) {
    for (const f of fs.readdirSync(new URL(`../${dir}/`, import.meta.url), { recursive: true })) {
      if (f.endsWith("diag.mjs") || !/\.m?js$/.test(f)) continue;
      if (/console\./.test(fs.readFileSync(new URL(`../${dir}/${f}`, import.meta.url), "utf8"))) stray.push(`${dir}/${f}`);
    }
  }
  assert.deepEqual(stray, []);
});

test("the mastery hint runs inside the logger's guard: a failure is logged, other users' targeting is ignored", async () => {
  const n = env.logged.length;
  game.user.targets = new Set(["one"]);
  const broken = { name: "Broken", get document() { throw new Error("no token document"); } };
  Hooks.callAll("targetToken", game.users.find(u => u !== game.user), broken, true);
  await new Promise(r => setImmediate(r));
  assert.ok(!since(n).some(e => e.msg?.includes("mastery hint")), "another user's targeting is not this browser's hint");
  Hooks.callAll("targetToken", game.user, broken, true);
  await new Promise(r => setImmediate(r));
  assert.ok(since(n).some(e => e.level === "error" && e.msg?.includes("mastery hint")), JSON.stringify(since(n).map(e => e.msg)));
});

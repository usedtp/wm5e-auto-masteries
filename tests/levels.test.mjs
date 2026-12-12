// Rules that change with character level, checked at levels 1, 5, 11 and 20 (2024 PHB). Until 2.17.0 the module was
// only used with a level 3 party. Weapon Mastery counts by level are in mastery-caps.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { setupWorld, MOD } from "./helpers/world.mjs";

const E = await import("../scripts/engine/engine.mjs");
const LEVELS = [1, 5, 11, 20];
const PB = { 1: 2, 5: 3, 11: 4, 20: 6 }; // 2024 PHB Proficiency Bonus; dnd5e keeps it in system.attributes.prof
// dnd5e adds Push, Sap and Slow to weaponProf.mastery.bonus from Fighter level 9 (Tactical Master).
const tactical = level => (level >= 9 ? new Set(["push", "sap", "slow"]) : new Set());

test("Topple DC uses the attacker's Proficiency Bonus at levels 1, 5, 11 and 20 (8 + Str 3 + PB)", async t => {
  for (const level of LEVELS) await t.test(`level ${level}`, async t => {
    const w = setupWorld({ t });
    E.registerGMRequests();
    w.attacker.system.attributes.prof = PB[level];
    const m = w.attackMsg("topple", 30, w.ogre, { system: { mastery: "topple", ability: "str", targets: [w.target(w.ogre)] } });
    await E.onAttackCreated(m);
    assert.equal(m.flags[MOD].lines[0].save.dc, 11 + PB[level]);
  });
});

test("a level 9+ Fighter's attack uses the mastery dnd5e recorded (Tactical Master Slow on a Sap weapon)", async t => {
  const w = setupWorld({ t });
  E.registerGMRequests();
  const m = w.attackMsg("sap", 18, w.goblin, { system: { mastery: "slow", targets: [w.target(w.goblin)] } });
  await E.onDamageLanded({ messageId: w.damageMsg(m).id, targetUuid: w.goblin.uuid });
  assert.ok(w.fx(w.goblin, "slow"), "Slow applied");
  assert.ok(!w.fx(w.goblin, "sap"), "not the weapon's own Sap");
});

function hintSetup(t, level) {
  const w = setupWorld({ me: "p1", t });
  w.combat.turn = 0;
  E.registerHintSetting();
  const s = w.hintScene({ tokens: { me: [0, 0, w.attacker, 1], gob: [1, 0, w.goblin, -1] }, controlled: ["me"] });
  game.user.targets = new Set(["one"]);
  w.arm(w.attacker, [{ name: "Longsword", mastery: "sap", base: "longsword" }]);
  w.attacker.system.traits.weaponProf.mastery.bonus = tactical(level);
  return { ...w, ...s };
}

test("mastery hint at levels 1, 5, 11 and 20: Tactical Master's Push and Slow show only from level 9", async t => {
  for (const level of LEVELS) await t.test(`level ${level}`, t => {
    const w = hintSetup(t, level);
    const text = E.hintFor(game.user, w.tok("gob")) ?? "";
    assert.match(text, /Sap \(Longsword\)/, `level ${level}`);
    const tm = /Slow \(Longsword, Tactical Master\)/.test(text) && /Push \(Longsword, Tactical Master\)/.test(text);
    assert.equal(tm, level >= 9, `level ${level}: ${text}`);
    assert.ok(!/Sap \(Longsword, Tactical Master\)/.test(text), "the weapon's own mastery is not listed twice");
  });
});

test("Tactical Master: no swap for a weapon whose mastery the character does not know, or a mastery another weapon has", t => {
  const w = hintSetup(t, 11);
  w.arm(w.attacker, [{ name: "Greatsword", mastery: "graze", base: "greatsword", known: false }]);
  w.attacker.system.traits.weaponProf.mastery.bonus = tactical(11);
  assert.equal(E.hintFor(game.user, w.tok("gob")), null, "PHB: a weapon whose mastery you know");
  w.arm(w.attacker, [{ name: "Longsword", mastery: "sap", base: "longsword" }, { name: "Spear", mastery: "slow", base: "spear" }]);
  w.attacker.system.traits.weaponProf.mastery.bonus = tactical(11);
  const text = E.hintFor(game.user, w.tok("gob")) ?? "";
  assert.match(text, /Slow \(Spear\)/);
  assert.ok(!/Slow \(Longsword, Tactical Master\)/.test(text), text);
});

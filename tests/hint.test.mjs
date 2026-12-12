// Mastery hint before an attack: which equipped weapon's mastery fits the creature a player targets.
// Pure fit rules first (2024 PHB mastery text), then the targetToken wiring on tests/helpers/world.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { setupWorld, MOD } from "./helpers/world.mjs";

const rules = await import("../scripts/engine/rules.mjs");
const E = await import("../scripts/engine/engine.mjs");

/* ---------- Fit rules (pure) ---------- */
test("Topple fits a standing creature, not one already Prone (PHB: the save knocks it Prone)", () => {
  assert.equal(rules.masteryFit("topple", {}).fit, "good");
  assert.equal(rules.masteryFit("topple", { prone: true }).fit, "no");
});

test("Push fits Large or smaller, not Huge or Gargantuan (PHB: Large or smaller)", () => {
  assert.equal(rules.masteryFit("push", { size: "lg" }).fit, "ok");
  assert.equal(rules.masteryFit("push", { size: "huge" }).fit, "no");
  assert.equal(rules.masteryFit("push", { size: "grg" }).fit, "no");
  assert.equal(rules.masteryFit("push", {}).fit, "ok", "unknown size is not ruled out");
});

test("Sap and Slow do not fit a creature that already has them (PHB: Slow's reduction does not exceed 10 ft)", () => {
  assert.equal(rules.masteryFit("sap", {}).fit, "good");
  assert.equal(rules.masteryFit("sap", { sapped: true }).fit, "no");
  assert.equal(rules.masteryFit("slow", {}).fit, "ok");
  assert.equal(rules.masteryFit("slow", { slowed: true }).fit, "no");
});

test("Cleave fits only a melee weapon with a second enemy in reach, once per turn", () => {
  assert.equal(rules.masteryFit("cleave", { cleaveTarget: true }).fit, "good");
  assert.equal(rules.masteryFit("cleave", { cleaveTarget: false }).fit, "no");
  assert.equal(rules.masteryFit("cleave", { cleaveTarget: true, cleaveUsed: true }).fit, "no");
  assert.equal(rules.masteryFit("cleave", { cleaveTarget: true, melee: false }).fit, "no");
});

test("Nick fits with a second Light weapon, once per turn; Graze and Vex always fit", () => {
  assert.equal(rules.masteryFit("nick", { nickWeapon: true }).fit, "good");
  assert.equal(rules.masteryFit("nick", { nickWeapon: false }).fit, "no");
  assert.equal(rules.masteryFit("nick", { nickWeapon: true, nickUsed: true }).fit, "no");
  assert.equal(rules.masteryFit("graze", {}).fit, "ok");
  assert.equal(rules.masteryFit("vex", {}).fit, "ok");
  assert.equal(rules.masteryFit("unknown", {}).fit, "no");
});

test("the hint lists at most 3 fitting masteries, best first, and leads with Vex Advantage", () => {
  const opts = [{ weapon: "Spear", mastery: "slow" }, { weapon: "Maul", mastery: "topple" }, { weapon: "Pike", mastery: "push" }, { weapon: "Club", mastery: "slow" }];
  const text = rules.masteryHint(opts, { target: "Goblin" });
  assert.match(text, /^Weapon mastery against Goblin: Topple \(Maul\)/);
  assert.equal((text.match(/\(/g) ?? []).length, 3, `3 weapons named: ${text}`);
  assert.match(rules.masteryHint([], { target: "Goblin", vexReady: true }), /Vex: you have Advantage/);
  assert.equal(rules.masteryHint([{ weapon: "Maul", mastery: "topple" }], { target: "Goblin", prone: true }), null);
});

/* ---------- targetToken wiring ---------- */
function setup(t, { turn = 0 } = {}) {
  const w = setupWorld({ me: "p1", t });
  w.combat.turn = turn;
  E.registerHintSetting();
  const s = w.hintScene({ tokens: { me: [0, 0, w.attacker, 1], gob: [1, 0, w.goblin, -1], ogre: [1, 1, w.ogre, -1] }, controlled: ["me"] });
  game.user.targets = new Set(["one"]); // Foundry updates the user's targets before it calls targetToken
  return { ...w, ...s };
}

test("a player targeting an enemy on their turn sees the known masteries that fit it", t => {
  const w = setup(t);
  w.arm(w.attacker, [{ name: "Maul", mastery: "topple", base: "maul" }, { name: "Greataxe", mastery: "cleave", base: "greataxe" }]);
  const text = E.onTargetToken(game.user, { document: w.tok("gob") }, true);
  assert.match(text ?? "", /Topple \(Maul\)/);
  assert.match(text, /Cleave \(Greataxe\).*second attack/, "the ogre next to the goblin is in reach");
  assert.equal(w.notes.at(-1)?.message, text, "shown as a notice");
});

test("a weapon whose base weapon the character has not mastered is left out", t => {
  const w = setup(t);
  w.arm(w.attacker, [{ name: "Maul", mastery: "topple", base: "maul", known: false }]);
  assert.equal(E.hintFor(game.user, w.tok("gob")), null);
});

test("no hint on someone else's turn, for an ally, or for an unequipped weapon", t => {
  const w = setup(t, { turn: 1 });
  w.arm(w.attacker, [{ name: "Maul", mastery: "topple", base: "maul" }]);
  assert.equal(E.hintFor(game.user, w.tok("gob")), null, "goblin's turn");
  w.combat.turn = 0;
  w.tok("gob").disposition = 1;
  assert.equal(E.hintFor(game.user, w.tok("gob")), null, "same side");
  w.tok("gob").disposition = -1;
  w.arm(w.attacker, [{ name: "Maul", mastery: "topple", base: "maul", equipped: false }]);
  assert.equal(E.hintFor(game.user, w.tok("gob")), null, "not equipped");
});

test("the hint follows the target's state: Prone, already Sapped, and Vex ready against it", async t => {
  const w = setup(t);
  w.arm(w.attacker, [{ name: "Maul", mastery: "topple", base: "maul" }, { name: "Mace", mastery: "sap", base: "mace" }]);
  w.goblin.statuses.add("prone");
  await w.goblin.createEmbeddedDocuments("ActiveEffect", [{ flags: { [MOD]: { mastery: "sap" } } }]);
  assert.equal(E.hintFor(game.user, w.tok("gob")), null, "Topple and Sap both ruled out");
  await w.attacker.createEmbeddedDocuments("ActiveEffect", [{ flags: { [MOD]: { mastery: "vex", targetUuid: w.goblin.uuid } } }]);
  assert.match(E.hintFor(game.user, w.tok("gob")) ?? "", /Vex: you have Advantage/);
});

test("Cleave used this turn is left out", async t => {
  const w = setup(t);
  w.arm(w.attacker, [{ name: "Greataxe", mastery: "cleave", base: "greataxe" }]);
  await w.attacker.setFlag(MOD, "cleaveTurn", rules.turnKey(E.turnStamp(w.attacker)));
  assert.equal(E.hintFor(game.user, w.tok("gob")), null);
});

test("Nick fits only with a second equipped Light weapon", t => {
  const w = setup(t);
  w.arm(w.attacker, [{ name: "Scimitar", mastery: "nick", base: "scimitar", light: true }]);
  assert.equal(E.hintFor(game.user, w.tok("gob")), null);
  w.arm(w.attacker, [{ name: "Scimitar", mastery: "nick", base: "scimitar", light: true }, { name: "Dagger", mastery: "nick", base: "dagger", light: true }]);
  assert.match(E.hintFor(game.user, w.tok("gob")) ?? "", /Nick \(Scimitar\)/);
});

test("the same hint is not repeated, and nothing shows when the player turned it off or targets several creatures", t => {
  const w = setup(t);
  w.arm(w.attacker, [{ name: "Spear", mastery: "slow", base: "spear" }]);
  assert.ok(E.onTargetToken(game.user, { document: w.tok("ogre") }, true));
  assert.equal(E.onTargetToken(game.user, { document: w.tok("ogre") }, true), null, "same target and text within a minute");
  assert.equal(E.onTargetToken(game.user, { document: w.tok("gob") }, false), null, "untargeting");
  game.user.targets = new Set([1, 2]);
  assert.equal(E.onTargetToken(game.user, { document: w.tok("gob") }, true), null, "two targets");
  game.user.targets = new Set([1]);
  game.settings.set(MOD, "masteryHint", false);
  assert.equal(E.onTargetToken(game.user, { document: w.tok("gob") }, true), null, "setting off");
  game.settings.set(MOD, "masteryHint", true);
  assert.match(E.onTargetToken(game.user, { document: w.tok("gob") }, true) ?? "", /Slow \(Spear\)/, "back on: shown");
});

test("an NPC's weapon gives a hint only under the NPC house rule", t => {
  const w = setup(t);
  game.user = game.users.get("gm");
  w.combat.turn = 1;
  w.hintScene({ tokens: { gob: [1, 0, w.goblin, -1], me: [0, 0, w.attacker, 1] }, controlled: ["gob"] });
  w.arm(w.goblin, [{ name: "Maul", mastery: "topple", base: "maul", known: false }]);
  const pc = canvas.scene.tokens.get("me");
  assert.equal(E.hintFor(game.user, pc), null, "PHB: NPCs use no masteries");
  Object.assign(w.settings, { homebrew: true, npcMasteries: "all" });
  assert.match(E.hintFor(game.user, pc) ?? "", /Topple \(Maul\)/);
});

test("with no controlled token the user's assigned character attacks", t => {
  const w = setup(t);
  canvas.tokens.controlled = [];
  game.user.character = w.attacker;
  w.arm(w.attacker, [{ name: "Maul", mastery: "topple", base: "maul" }]);
  assert.match(E.hintFor(game.user, w.tok("gob")) ?? "", /Topple/);
  game.user.character = null;
  assert.equal(E.hintFor(game.user, w.tok("gob")), null);
});

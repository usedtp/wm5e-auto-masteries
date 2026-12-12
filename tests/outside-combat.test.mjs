// Masteries outside a started combat (2024 PHB: no combat-only limit). An ambush before initiative applies its
// mastery; its effects end at the attacker's first combat turn, or once the game clock moves a round (6 seconds).
import test from "node:test";
import assert from "node:assert/strict";
import { setupWorld, MOD } from "./helpers/world.mjs";

const rules = await import("../scripts/engine/rules.mjs");
const E = await import("../scripts/engine/engine.mjs");

/** A world where the combat exists but has not started: every attack is outside combat. */
function setup(t) {
  const w = setupWorld({ t });
  E.registerGMRequests();
  w.combat.started = false;
  return w;
}
const line = (msg, m) => msg.flags[MOD]?.lines?.find(l => l.mastery === m);
const ev = (kind, combatantId, actorUuid, round = 1, turn = 0) => ({ kind, combatId: "c1", round, turn, combatantId, actorUuid });

/* ---------- Rules (pure) ---------- */
test("an outside-combat source ends at the attacker's own first combat turn, on its edge, and no one else's", () => {
  const applied = { combatId: null, round: 0, turn: 0, combatantId: null, actorUuid: "Actor.pc1", at: 0 };
  assert.ok(rules.sourceExpires({ edge: "start", applied }, ev("start", "cbPC", "Actor.pc1")));
  assert.ok(!rules.sourceExpires({ edge: "start", applied }, ev("start", "cbG", "Actor.npc1")), "the goblin's turn");
  assert.ok(!rules.sourceExpires({ edge: "end", applied }, ev("start", "cbPC", "Actor.pc1")), "Vex waits for the end of that turn");
  assert.ok(rules.sourceExpires({ edge: "end", applied }, ev("end", "cbPC", "Actor.pc1")));
});

test("outside combat, a round of the game clock (6 seconds, PHB) ends it; combat stamps never expire by the clock", () => {
  const applied = { combatId: null, actorUuid: "Actor.pc1", at: 100 };
  assert.ok(!rules.outsideExpired(applied, 105));
  assert.ok(rules.outsideExpired(applied, 106));
  assert.ok(!rules.outsideExpired({ combatId: "c1", at: 0 }, 1000));
  assert.ok(!rules.outsideExpired(null, 1000));
});

test("once-per-turn outside combat: the turn is the 6-second slice of the game clock", () => {
  assert.equal(rules.turnKey({ combatId: null, at: 7 }), "out.1");
  assert.equal(rules.turnKey({ combatId: null, at: 11 }), "out.1");
  assert.equal(rules.turnKey({ combatId: null, at: 12 }), "out.2");
  assert.equal(rules.turnKey({ combatId: "c1", round: 2, turn: 1 }), "c1.2.1", "combat keys unchanged");
});

/* ---------- Engine ---------- */
test("an ambush before combat starts applies Sap, with a stamp naming the attacker and the clock", async t => {
  const { attacker, goblin, attackMsg, fx, clock } = setup(t);
  clock(30);
  const m = attackMsg("sap", 18);
  await E.onAttackCreated(m);
  assert.ok(fx(goblin, "sap"), "Sap on the target");
  const applied = line(m, "sap")?.applied;
  assert.equal(applied?.combatId, null);
  assert.equal(applied?.actorUuid, attacker.uuid);
  assert.equal(applied?.at, 30);
});

test("Sap from an ambush ends when the attacker's first combat turn starts, not on another creature's turn", async t => {
  const { combat, goblin, attackMsg, fx } = setup(t);
  const m = attackMsg("sap", 18);
  await E.onAttackCreated(m);
  combat.started = true;
  await E.onTurnChange(combat, { round: 0, turn: null, combatantId: null }, { round: 1, turn: 1, combatantId: "cbG" });
  assert.ok(fx(goblin, "sap"), "still there on the goblin's turn");
  assert.equal(line(m, "sap").status, "applied");
  await E.onTurnChange(combat, { round: 1, turn: 1, combatantId: "cbG" }, { round: 2, turn: 0, combatantId: "cbPC" });
  assert.ok(!fx(goblin, "sap"), "gone at the attacker's turn start");
  assert.equal(line(m, "sap").status, "approved", "its line is approved");
});

test("an effect on a creature left out of the combat still ends at the attacker's first turn", async t => {
  const { combat, goblin, attackMsg, fx } = setup(t);
  await E.onAttackCreated(attackMsg("sap", 18));
  combat.combatants = combat.combatants.filter(c => c.id !== "cbG");
  combat.started = true;
  await E.onTurnChange(combat, { round: 0, turn: null, combatantId: null }, { round: 1, turn: 0, combatantId: "cbPC" });
  assert.ok(!fx(goblin, "sap"));
});

test("Vex from an ambush lasts until the end of the attacker's first combat turn", async t => {
  const { combat, attacker, goblin, attackMsg, damageMsg } = setup(t);
  const m = attackMsg("vex", 18);
  await E.onDamageLanded({ messageId: damageMsg(m).id, targetUuid: goblin.uuid });
  const vex = () => attacker.effects.find(e => e.flags[MOD]?.mastery === "vex");
  assert.ok(vex(), "Vex applied outside combat");
  combat.started = true;
  await E.onTurnChange(combat, { round: 0, turn: null, combatantId: null }, { round: 1, turn: 0, combatantId: "cbPC" });
  assert.ok(vex(), "kept through the start of that turn");
  await E.onTurnChange(combat, { round: 1, turn: 0, combatantId: "cbPC" }, { round: 1, turn: 1, combatantId: "cbG" });
  assert.ok(!vex(), "gone at its end");
});

test("with no combat, the effect ends once the game clock moves 6 seconds, and its line is approved", async t => {
  const { goblin, attackMsg, fx, clock } = setup(t);
  clock(100);
  const m = attackMsg("sap", 18);
  await E.onAttackCreated(m);
  await E.onWorldTime(clock(105));
  assert.ok(fx(goblin, "sap"), "5 seconds: still there");
  await E.onWorldTime(clock(106));
  assert.ok(!fx(goblin, "sap"), "6 seconds: gone");
  assert.equal(line(m, "sap").status, "approved");
});

test("the clock leaves combat masteries alone, and only the active GM acts on it", async t => {
  const { combat, goblin, attackMsg, fx, clock } = setup(t);
  combat.started = true;
  await E.onAttackCreated(attackMsg("sap", 18));
  await E.onWorldTime(clock(600));
  assert.ok(fx(goblin, "sap"), "combat Sap waits for the attacker's turn");
  combat.started = false;
  const ogreHit = attackMsg("sap", 18, combat.combatants[2].actor);
  await E.onAttackCreated(ogreHit);
  game.user = game.users.get("p1");
  await E.onWorldTime(clock(700));
  assert.ok(fx(combat.combatants[2].actor, "sap"), "a player's browser changes nothing");
  game.user = game.users.get("gm");
  await E.onWorldTime(clock(700));
  assert.ok(!fx(combat.combatants[2].actor, "sap"), "the GM's browser removes it");
});

test("Nick is available outside combat, once per clock slice", async t => {
  const { attacker, attackMsg } = setup(t);
  game.user = game.users.get("p1");
  const m = attackMsg("nick", 18);
  assert.equal(E.nickAvailable(m), true, "no turn order outside combat");
  await attacker.setFlag(MOD, "nickTurn", rules.turnKey(E.applyStamp(attacker)));
  assert.equal(E.nickAvailable(m), false, "already used in this slice");
});

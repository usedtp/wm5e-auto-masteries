// 2024 PHB rule fixes: effects end with the fight (WM-3), Topple and Graze use the attack's real ability (WM-10),
// Cleave damage is found from the roll's own card (WM-11), Cleave asks and hides unseen names (WM-4).
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setupWorld, fastTime, MOD } from "./helpers/world.mjs";

const w = setupWorld();
const { attacker, goblin, ogre, combat, Message, messages } = w;
beforeEach(t => fastTime(t)); // the engine's 400 ms claim wait runs on fake time
const E = await import("../scripts/engine/engine.mjs");
const { hostileTo, nameSeenBy, attackAbilityMod } = E._test;

const effectOn = async (actor, mastery, applied) => (await actor.createEmbeddedDocuments("ActiveEffect", [{ name: mastery, flags: { [MOD]: { mastery, sources: [{ id: `s-${mastery}`, edge: "end", applied }] } } }]))[0];
const fromPC = { combatId: "c1", round: 1, turn: 0, combatantId: "cbPC" };
const fromOgre = { combatId: "c1", round: 1, turn: 2, combatantId: "cbO" };
const otherFight = { combatId: "c2", round: 1, turn: 0, combatantId: "cbX" };

test("WM-3: ending the combat removes every mastery effect from that fight, and only that fight", async () => {
  const slow = await effectOn(goblin, "slow", fromPC);
  const sap = await effectOn(ogre, "sap", fromOgre);
  const keep = await effectOn(goblin, "vex", otherFight);
  const card = new Message({ id: "endcard", type: "attack", flags: { [MOD]: { lines: [{ id: "l1", mastery: "slow", status: "applied", applied: fromPC }] } } });
  messages.push(card);
  await E.onCombatEnd(combat);
  assert.ok(!goblin.effects.includes(slow) && !ogre.effects.includes(sap), "effects from this fight are gone");
  assert.ok(goblin.effects.includes(keep), "an effect from another fight stays");
  assert.equal(card.flags[MOD].lines[0].status, "approved", "pending lines from this fight are approved");
  await keep.delete();
});

test("WM-3: removing a combatant ends only the masteries that combatant applied", async () => {
  const slow = await effectOn(goblin, "slow", fromPC);
  const sap = await effectOn(goblin, "sap", fromOgre);
  await E.onCombatantRemoved({ id: "cbPC", parent: combat, actor: attacker });
  assert.ok(!goblin.effects.includes(slow), "the removed fighter's Slow ends");
  assert.ok(goblin.effects.includes(sap), "the ogre's Sap stays");
  await sap.delete();
});

test("WM-3: only the active GM ends effects", async () => {
  const slow = await effectOn(goblin, "slow", fromPC);
  w.setUser("p1");
  try { await E.onCombatEnd(combat); } finally { w.setUser("gm"); }
  assert.ok(goblin.effects.includes(slow));
  await slow.delete();
});

test("WM-10: a blank ability on the card resolves through the activity (finesse or ranged picks Dex)", () => {
  const m = new Message({ id: "ab1", system: { ability: "" } });
  m.getAssociatedActivity = () => ({ ability: "dex" });
  assert.deepEqual(attackAbilityMod(m, attacker, null), { ability: "dex", mod: 1 });
  const s = new Message({ id: "ab2", system: { ability: "str" } });
  s.getAssociatedActivity = () => ({ ability: "dex" });
  assert.equal(attackAbilityMod(s, attacker, null).mod, 3, "the card's own ability wins");
});

test("WM-10: no ability found logs unclear and uses 0, not Strength", () => {
  const m = new Message({ id: "ab3", system: { ability: "" } });
  m.getAssociatedActivity = () => ({ ability: "" });
  assert.deepEqual(attackAbilityMod(m, attacker, null), { ability: null, mod: 0 });
  assert.ok(w.unclear("no-ability:ab3").length);
});

test("WM-11: the clicked card or the message config's originating card decides Cleave damage", () => {
  const cleave = new Message({ id: "cl1", type: "attack", flags: { [MOD]: { extra: "cleave" } } });
  const plain = new Message({ id: "pl1", type: "attack" });
  messages.push(cleave, plain);
  const clicked = id => ({ event: { target: { closest: () => ({ dataset: { messageId: id } }) } } });
  assert.equal(E.isCleaveDamage(clicked("cl1")), true);
  assert.equal(E.isCleaveDamage(clicked("pl1")), false);
  assert.equal(E.isCleaveDamage({}, { data: { flags: { dnd5e: { originatingMessage: "cl1" } } } }), true);
  assert.equal(E.isCleaveDamage({}, { data: { system: { originatingMessage: "pl1" } } }), false);
});

test("WM-11: rolled from the sheet, the latest attack card from that activity decides", () => {
  messages.push(new Message({ id: "a1", type: "attack", activityUuid: "Act.cl", flags: { [MOD]: { extra: "cleave" } } }));
  assert.equal(E.isCleaveDamage({ subject: { uuid: "Act.cl" } }), true);
  messages.push(new Message({ id: "a2", type: "attack", activityUuid: "Act.cl" }));
  assert.equal(E.isCleaveDamage({ subject: { uuid: "Act.cl" } }), false, "a later normal attack is not Cleave");
  assert.equal(E.isCleaveDamage({ subject: { uuid: "Act.none" } }), false);
});

test("WM-4: only friendly against hostile counts as hostile", () => {
  assert.equal(hostileTo({ disposition: 1 }, { disposition: -1 }), true);
  assert.equal(hostileTo({ disposition: -1 }, { disposition: 1 }), true);
  assert.equal(hostileTo({ disposition: 1 }, { disposition: 0 }), false, "neutral is asked about");
  assert.equal(hostileTo({ disposition: 1 }, { disposition: 1 }), false, "an ally is asked about");
  assert.equal(hostileTo({ disposition: 1 }, { disposition: -2 }), false, "secret is asked about");
});

test("WM-4: a token's name shows to a player only as its Display Name setting allows", () => {
  const p1 = game.users.get("p1"), gm = game.users.get("gm");
  const tok = (displayName, actor = goblin) => ({ displayName, actor });
  assert.equal(nameSeenBy(tok(0), gm), true, "the GM sees every name");
  assert.equal(nameSeenBy(tok(0), p1), false, "None hides it");
  assert.equal(nameSeenBy(tok(50), p1), true, "Always shows it");
  assert.equal(nameSeenBy(tok(30), p1), true, "Hover shows it");
  assert.equal(nameSeenBy(tok(40), p1), false, "Owner modes hide it from a non-owner");
  assert.equal(nameSeenBy(tok(40, attacker), p1), true, "and show it to the owner");
});

test("cleaveCheck: every reason a token is out of Cleave's reach is listed (shared with the cleave-check macro)", () => {
  // 5 ft squares; distance = Chebyshev squares x 5.
  const grid = { size: 100, getOffset: p => ({ i: Math.floor(p.y / 100), j: Math.floor(p.x / 100) }), getCenterPoint: o => ({ x: o.j * 100 + 50, y: o.i * 100 + 50 }),
    measurePath: ([a, b]) => ({ distance: 5 * Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / 100 }) };
  const tok = (id, col, row, o = {}) => ({ id, x: col * 100, y: row * 100, width: 1, height: 1, actor: { system: { attributes: { hp: { value: o.hp ?? 5 } } } }, hidden: !!o.hidden, disposition: o.disp ?? -1, name: id });
  const me = tok("me", 0, 0, { disp: 1 }), first = tok("first", 1, 0);
  const near = tok("near", 1, 1), far = tok("far", 3, 0), hidden = tok("hidden", 2, 1, { hidden: true }), down = tok("down", 0, 1, { hp: 0 }), ally = tok("ally", 1, 1, { disp: 1 });
  const scene = { grid, tokens: [me, first, near, far, hidden, down, ally] };
  const r = Object.fromEntries(E.cleaveCheck(scene, me, first, { system: { properties: new Set() } }).map(c => [c.token.id, c]));
  assert.equal(r.near.ok, true); assert.equal(r.near.hostile, true);
  assert.equal(r.ally.ok, true); assert.equal(r.ally.hostile, false, "an ally can be reached but is asked about");
  assert.ok(!r.far.ok && r.far.why.some(w => /first target/.test(w)) && r.far.why.some(w => /reach 5/.test(w)));
  assert.deepEqual(r.hidden.why, ["hidden", "10 ft from the attacker (reach 5)"]);
  assert.deepEqual(r.down.why, ["at 0 HP"]);
  assert.ok(!("me" in r) && !("first" in r));
  const pike = Object.fromEntries(E.cleaveCheck(scene, me, first, { system: { properties: new Set(["rch"]) } }).map(c => [c.token.id, c]));
  assert.deepEqual(pike.hidden.why, ["hidden"], "reach weapons reach 10 ft");
});

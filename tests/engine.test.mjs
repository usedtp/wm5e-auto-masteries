// Mastery engine: PHB rules and the Sap, Vex, Slow, Topple, Graze, Cleave and Nick flows, on the shared test kit
// (tests/helpers/world.mjs). Each test builds its own world; the 400 ms claim wait runs on fake time.
import test from "node:test";
import assert from "node:assert/strict";
import { setupWorld, MOD } from "./helpers/world.mjs";

const rules = await import("../scripts/engine/rules.mjs");
const E = await import("../scripts/engine/engine.mjs");

/** A fresh world for one test, with the engine's GM requests registered on it. */
function setup(t) {
  const w = setupWorld({ t });
  E.registerGMRequests();
  return w;
}

/* ---------- Rules (pure, no world) ---------- */
test("attack outcome: natural 20 hits, natural 1 misses, meeting AC hits, unknown AC gives none", () => {
  assert.ok(rules.attackOutcome({ total: 5, isCritical: true }, 20).hit);
  assert.ok(rules.attackOutcome({ total: 30, isFumble: true }, 10).miss);
  assert.ok(rules.attackOutcome({ total: 15 }, 15).hit && rules.attackOutcome({ total: 14 }, 15).miss);
  assert.equal(rules.attackOutcome({ total: 15 }, undefined), null);
});

test("eligible mastery: a PC uses the mastery dnd5e recorded; NPCs only by house rule", () => {
  assert.equal(rules.eligibleMastery({ actorType: "character", messageMastery: "sap" }), "sap");
  assert.equal(rules.eligibleMastery({ actorType: "character", messageMastery: undefined, itemMastery: "sap" }), null);
  assert.equal(rules.eligibleMastery({ actorType: "npc", itemMastery: "sap", homebrew: false, npcMode: "all" }), null, "PHB: NPCs get none");
  assert.equal(rules.eligibleMastery({ actorType: "npc", itemMastery: "sap", homebrew: true, npcMode: "all" }), "sap");
  assert.equal(rules.eligibleMastery({ actorType: "npc", itemMastery: "sap", homebrew: true, npcMode: "feature", npcHasFeature: false }), null);
});

test("expiry: start edge ends at the attacker's next turn start, end edge at the end of the next turn", () => {
  const applied = { combatId: "c1", round: 1, turn: 0, combatantId: "cbPC" };
  const at = (kind, round, turn = 0, combatantId = "cbPC") => ({ kind, combatId: "c1", round, turn, combatantId });
  assert.ok(!rules.sourceExpires({ edge: "start", applied }, at("start", 1)), "not in the turn it was applied");
  assert.ok(rules.sourceExpires({ edge: "start", applied }, at("start", 2)));
  assert.ok(!rules.sourceExpires({ edge: "end", applied }, at("end", 1)), "survives the end of the current turn");
  assert.ok(rules.sourceExpires({ edge: "end", applied }, at("end", 2)));
  assert.ok(!rules.sourceExpires({ edge: "start", applied }, at("start", 2, 1, "cbG")), "another combatant's turn does not expire it");
});

test("turn key for once-per-turn", () => {
  assert.equal(rules.turnKey({ combatId: "c1", round: 2, turn: 1 }), "c1.2.1");
  assert.equal(rules.turnKey(null), null);
});

/* ---------- Sap ---------- */
test("Sap (PHB): a hit puts Sap on the target and a line on the card; a miss does nothing", async t => {
  const { goblin, ogre, attackMsg, fx } = setup(t);
  const hit = attackMsg("sap", 18);
  await E.onAttackCreated(hit);
  assert.ok(fx(goblin, "sap"));
  assert.equal(hit.flags[MOD].lines[0].mastery, "sap");
  assert.equal(hit.flags[MOD].lines[0].status, "applied");
  const miss = attackMsg("sap", 3, ogre);
  await E.onAttackCreated(miss);
  assert.ok(!fx(ogre, "sap") && !miss.flags[MOD]?.lines);
});

test("Sap (PHB): the sapped creature's next attack has Disadvantage, and that attack uses it up", async t => {
  const { goblin, attackMsg, fx } = setup(t);
  await E.onAttackCreated(attackMsg("sap", 18));
  const cfg = { subject: { actor: goblin } };
  E.onPreRollAttack(cfg);
  assert.equal(cfg.disadvantage, true);
  await E.onRolledAttack([], { subject: { actor: goblin } });
  assert.ok(!fx(goblin, "sap"));
});

test("no mastery outside combat, and none while Automated Masteries 5e is active", async t => {
  const { goblin, combat, mods, attackMsg, fx } = setup(t);
  combat.started = false;
  await E.onAttackCreated(attackMsg("sap", 18));
  assert.ok(!fx(goblin, "sap"), "outside combat");
  combat.started = true;
  mods.wm5e.active = true;
  await E.onAttackCreated(attackMsg("sap", 18));
  assert.ok(!fx(goblin, "sap"), "engine idle while Automated Masteries 5e is active");
});

/* ---------- Vex ---------- */
test("Vex (PHB): only damage to the attack's target counts, and applying it twice adds one line", async t => {
  const { attacker, goblin, ogre, attackMsg, damageMsg } = setup(t);
  const v1 = attackMsg("vex", 18);
  const dv = damageMsg(v1);
  await E.onDamageLanded({ messageId: dv.id, targetUuid: ogre.uuid });
  assert.ok(!attacker.effects.some(e => e.flags[MOD]?.mastery === "vex"), "damage to a different creature");
  await E.onDamageLanded({ messageId: dv.id, targetUuid: goblin.uuid });
  const vex = attacker.effects.find(e => e.flags[MOD]?.mastery === "vex");
  assert.equal(vex?.flags[MOD].targetUuid, goblin.uuid, "effect on the attacker, tied to the target");
  await E.onDamageLanded({ messageId: dv.id, targetUuid: goblin.uuid });
  assert.equal(v1.flags[MOD].lines.length, 1);
});

test("Vex (PHB): Advantage on the next attack against that creature only, then used up", async t => {
  const { attacker, goblin, ogre, attackMsg, damageMsg } = setup(t);
  const v1 = attackMsg("vex", 18);
  await E.onDamageLanded({ messageId: damageMsg(v1).id, targetUuid: goblin.uuid });
  game.user.targets = new Set([{ actor: ogre }]);
  const other = { subject: { actor: attacker } };
  E.onPreRollAttack(other);
  assert.ok(!other.advantage, "no Advantage against another creature");
  game.user.targets = new Set([{ actor: goblin }]);
  const same = { subject: { actor: attacker } };
  E.onPreRollAttack(same);
  assert.equal(same.advantage, true);
  await E.onRolledAttack([], { subject: { actor: attacker } });
  assert.ok(!attacker.effects.some(e => e.flags[MOD]?.mastery === "vex"));
});

/* ---------- Slow ---------- */
test("Slow (PHB): -10 ft to every speed; a second hit adds a source, never a second -10", async t => {
  const { goblin, attackMsg, damageMsg, fx } = setup(t);
  await E.onDamageLanded({ messageId: damageMsg(attackMsg("slow", 18)).id, targetUuid: goblin.uuid });
  const slow = fx(goblin, "slow");
  assert.equal(slow?.system?.changes?.[0]?.key, "system.attributes.movement.bonus");
  assert.equal(slow.system.changes[0].value, "-10");
  await E.onDamageLanded({ messageId: damageMsg(attackMsg("slow", 18)).id, targetUuid: goblin.uuid });
  assert.equal(goblin.effects.filter(e => e.flags[MOD]?.mastery === "slow").length, 1);
  assert.equal(fx(goblin, "slow").flags[MOD].sources.length, 2);
});

test("Slow (PHB): nothing when the attack missed", async t => {
  const { ogre, attackMsg, damageMsg, fx } = setup(t);
  await E.onDamageLanded({ messageId: damageMsg(attackMsg("slow", 2, ogre)).id, targetUuid: ogre.uuid });
  assert.ok(!fx(ogre, "slow"));
});

test("Reject removes only that hit's Slow; the last source removed deletes the effect", async t => {
  const { goblin, attackMsg, damageMsg, fx } = setup(t);
  const s1 = attackMsg("slow", 18), s2 = attackMsg("slow", 18);
  await E.onDamageLanded({ messageId: damageMsg(s1).id, targetUuid: goblin.uuid });
  await E.onDamageLanded({ messageId: damageMsg(s2).id, targetUuid: goblin.uuid });
  await E.rejectLine(s2, s2.flags[MOD].lines[0].id);
  assert.equal(s2.flags[MOD].lines[0].status, "rejected");
  assert.equal(fx(goblin, "slow").flags[MOD].sources.length, 1);
  await E.rejectLine(s1, s1.flags[MOD].lines[0].id);
  assert.ok(!fx(goblin, "slow"));
});

test("a rejected mastery stays rejected on later damage", async t => {
  const { ogre, attackMsg, damageMsg, fx } = setup(t);
  const s6 = attackMsg("slow", 18, ogre);
  const d6 = damageMsg(s6);
  await E.onDamageLanded({ messageId: d6.id, targetUuid: ogre.uuid });
  await E.rejectLine(s6, s6.flags[MOD].lines[0].id);
  await E.onDamageLanded({ messageId: d6.id, targetUuid: ogre.uuid });
  assert.ok(!fx(ogre, "slow"));
  assert.equal(s6.flags[MOD].lines.length, 1);
});

test("turn change: Slow lasts through the target's turn and ends at the start of the attacker's next turn; pending lines are approved", async t => {
  const { goblin, combat, attackMsg, damageMsg, fx } = setup(t);
  const s4 = attackMsg("slow", 18);
  await E.onDamageLanded({ messageId: damageMsg(s4).id, targetUuid: goblin.uuid });
  await E.onTurnChange(combat, { round: 1, turn: 0, combatantId: "cbPC" }, { round: 1, turn: 1, combatantId: "cbG" });
  assert.ok(fx(goblin, "slow"));
  assert.equal(s4.flags[MOD].lines[0].status, "applied");
  await E.onTurnChange(combat, { round: 1, turn: 2, combatantId: "cbO" }, { round: 2, turn: 0, combatantId: "cbPC" });
  assert.ok(!fx(goblin, "slow"));
  assert.equal(s4.flags[MOD].lines[0].status, "approved");
});

test("the Apply weapon mastery button applies Slow when HP was changed by hand", async t => {
  const { goblin, attackMsg, damageMsg, fx } = setup(t);
  await E.onDamageLanded({ messageId: damageMsg(attackMsg("slow", 18)).id, manual: true });
  assert.ok(fx(goblin, "slow"));
});

test("multiple targets: no mastery, reported as unclear", async t => {
  const w = setup(t);
  const mt = new w.Message({ id: "mt1", type: "attack", item: w.weapon("sap"), actor: w.attacker, system: { mastery: "sap", targets: [w.target(w.goblin), w.target(w.ogre)] }, rolls: [{ total: 18 }] });
  w.messages.push(mt);
  await E.onAttackCreated(mt);
  assert.ok(!w.fx(w.goblin, "sap") && !w.fx(w.ogre, "sap"));
  assert.ok(w.unclear("multi-target:").length);
});

/* ---------- Claim ---------- */
test("two browsers of the same GM: only the one whose claim sticks acts", async t => {
  setup(t);
  const doc = { flags: {}, async setFlag(m, k, v) { const p = k.split("."); let c = (this.flags[m] ??= {}); p.slice(0, -1).forEach(x => c = c[x] ??= {}); c[p.at(-1)] = v; } };
  const first = E.claim(doc, "x");
  await doc.setFlag(MOD, "claims.x", "other-browser");
  assert.equal(await first, false, "claim lost to another browser");
  assert.equal(await E.claim(doc, "y"), true, "claim won");
});

/* ---------- Topple ---------- */
const toppleAttack = (w, ability, total = 18) => w.attackMsg("topple", total, w.ogre, { system: { mastery: "topple", ability, targets: [w.target(w.ogre)] } });

test("Topple (PHB): DC 8 + ability + PB, Constitution save; a failed save makes the target Prone and Reject removes it", async t => {
  const w = setup(t);
  const t1 = toppleAttack(w, "str");
  await E.onAttackCreated(t1);
  const line = t1.flags[MOD].lines[0];
  assert.equal(line.mastery, "topple");
  assert.equal(line.save.dc, 13, "8 + 3 Str + 2 PB");
  assert.equal(line.actions[0].id, "rollSave");
  w.setSave(9);
  await E.runLineAction(t1, line.id, "rollSave");
  assert.equal(w.ogre.lastSave.ability, "con");
  assert.equal(w.ogre.lastSave.target, 13);
  assert.ok(w.ogre.statuses.has("prone") && /failed/.test(t1.flags[MOD].lines[0].text));
  await E.rejectLine(t1, line.id);
  assert.ok(!w.ogre.statuses.has("prone"));
});

test("Topple (PHB): the DC uses the ability the attack used; a made save leaves the target standing", async t => {
  const w = setup(t);
  w.setSave(15);
  const t2 = toppleAttack(w, "dex");
  await E.onAttackCreated(t2);
  assert.equal(t2.flags[MOD].lines[0].save.dc, 11, "Dex +1");
  await E.runLineAction(t2, t2.flags[MOD].lines[0].id, "rollSave");
  assert.ok(!w.ogre.statuses.has("prone") && /made/.test(t2.flags[MOD].lines[0].text));
});

test("Topple (PHB): a target already Prone gets no save", async t => {
  const w = setup(t);
  w.ogre.statuses.add("prone");
  const t3 = toppleAttack(w, "str");
  await E.onAttackCreated(t3);
  assert.match(t3.flags[MOD].lines[0].text, /already Prone/);
  assert.ok(!t3.flags[MOD].lines[0].actions);
});

/* ---------- Graze ---------- */
const grazeAttack = (w, total) => w.attackMsg("graze", total, w.ogre, { system: { mastery: "graze", ability: "str", targets: [w.target(w.ogre)] } });

test("Graze (PHB): a miss posts a damage card for the ability modifier; Reject deletes the card", async t => {
  const w = setup(t);
  const g1 = grazeAttack(w, 2);
  await E.onAttackCreated(g1);
  const card = w.messages.find(m => m.flags?.[MOD]?.extra === "graze");
  assert.equal(card?.type, "damage");
  assert.equal(card.rolls[0].total, 3);
  assert.equal(card.rolls[0].options.type, "slashing");
  assert.match(g1.flags[MOD].lines[0].text, /Graze: 3 slashing damage/);
  await E.rejectLine(g1, g1.flags[MOD].lines[0].id);
  assert.ok(!w.messages.includes(card));
});

test("Graze (PHB): nothing on a hit, nothing when the modifier is 0", async t => {
  const w = setup(t);
  const g2 = grazeAttack(w, 18);
  await E.onAttackCreated(g2);
  assert.ok(!g2.flags[MOD]?.lines);
  w.attacker.system.abilities.str.mod = 0;
  const g3 = grazeAttack(w, 2);
  await E.onAttackCreated(g3);
  assert.ok(!g3.flags[MOD]?.lines);
});

/* ---------- Cleave ---------- */
test("Cleave damage (PHB): a positive ability modifier is dropped, a negative one stays; only on the Cleave card", t => {
  const w = setup(t);
  w.messages.push(new w.Message({ id: "cc1", type: "usage", flags: { [MOD]: { extra: "cleave" } } }), new w.Message({ id: "nc1", type: "usage" }));
  const from = id => ({ target: { closest: () => ({ dataset: { messageId: id } }) } });
  const roll = (id, mod) => ({ event: from(id), rolls: [{ base: true, parts: ["1d12", "@mod"], data: { mod } }] });
  let cfg = roll("cc1", 3);
  E.onPreRollDamage(cfg);
  assert.equal(cfg.rolls[0].parts.join(), "1d12");
  cfg = roll("cc1", -1);
  E.onPreRollDamage(cfg);
  assert.equal(cfg.rolls[0].parts.join(), "1d12,@mod");
  cfg = roll("nc1", 3);
  E.onPreRollDamage(cfg);
  assert.equal(cfg.rolls[0].parts.join(), "1d12,@mod", "normal damage untouched");
});

/* ---------- Nick ---------- */
test("Nick (PHB): only another equipped Light weapon with an attack", () => {
  const lw = (id, props, equipped = true) => ({ id, type: "weapon", name: id, system: { properties: new Set(props), equipped, activities: [{ type: "attack" }] } });
  const actor = { items: [lw("dagger", ["lgt"]), lw("shortsword", ["lgt"]), lw("longsword", []), lw("sickle", ["lgt"], false)] };
  assert.equal(E.nickWeapons(actor, { id: "dagger" }).map(i => i.id).join(), "shortsword");
});

/* ---------- GM and other engines ---------- */
test("no GM online: the job is skipped and logged to usedtp Logger", async t => {
  const w = setup(t);
  game.users.get("gm").active = false;
  await E.askGM("damage", { messageId: "x", targetUuid: w.goblin.uuid });
  assert.ok(w.at("warn").some(l => /no GM online/.test(l.msg)));
});

test("Automated Conditions 5e: detected, the GM warned once, and logged to usedtp Logger", t => {
  const w = setup(t);
  assert.ok(!E.conditionsModuleActive(), "off: not reported");
  w.mods.ac5e.active = true;
  assert.ok(E.conditionsModuleActive());
  E.warnIfOtherEngine();
  E.warnIfOtherEngine();
  assert.equal(w.notes.filter(n => n.type === "warning").length, 1);
  assert.ok(w.at("warn").some(l => /Automated Conditions 5e/.test(l.msg)));
});

test("self-test: house rules are off in memory for the run, and the world setting is not written", t => {
  const w = setup(t);
  const club = { type: "weapon", name: "Club", parent: w.goblin, system: { mastery: "slow" } };
  const npcAttack = { type: "attack", system: {}, getAssociatedItem: () => club, getAssociatedActor: () => w.goblin };
  Object.assign(w.settings, { homebrew: true, npcMasteries: "all" });
  assert.equal(E.masteryFor(npcAttack), "slow", "house rules on: NPC uses its weapon mastery");
  E.forcePhbRules(true);
  try {
    assert.equal(E.masteryFor(npcAttack), null);
    assert.equal(w.settings.homebrew, true);
  } finally { E.forcePhbRules(false); }
  assert.equal(E.masteryFor(npcAttack), "slow", "after the self-test, house rules apply again");
});

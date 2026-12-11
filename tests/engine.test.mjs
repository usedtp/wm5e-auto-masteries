// Mastery engine: PHB rules and the Sap, Vex, Slow flows, on the shared test kit (tests/helpers/world.mjs).
import assert from "node:assert/strict";
import { setupWorld, MOD } from "./helpers/world.mjs";

let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; };

const w = setupWorld();
const { attacker, goblin, ogre, combat, messages, settings, logs, Message, weapon } = w;
let n = 0;

const rules = await import("../scripts/engine/rules.mjs");
const E = await import("../scripts/engine/engine.mjs");
E.registerGMRequests();

/* ---------- Rules ---------- */
ok(rules.attackOutcome({ total: 5, isCritical: true }, 20).hit, "natural 20 always hits");
ok(rules.attackOutcome({ total: 30, isFumble: true }, 10).miss, "natural 1 always misses");
ok(rules.attackOutcome({ total: 15 }, 15).hit && rules.attackOutcome({ total: 14 }, 15).miss, "meets AC hits, below misses");
ok(rules.attackOutcome({ total: 15 }, undefined) === null, "unknown AC gives no outcome");
ok(rules.eligibleMastery({ actorType: "character", messageMastery: "sap" }) === "sap", "PC uses the mastery dnd5e recorded");
ok(rules.eligibleMastery({ actorType: "character", messageMastery: undefined, itemMastery: "sap" }) === null, "PC without the mastery gets none");
ok(rules.eligibleMastery({ actorType: "npc", itemMastery: "sap", homebrew: false, npcMode: "all" }) === null, "NPC: no masteries without homebrew");
ok(rules.eligibleMastery({ actorType: "npc", itemMastery: "sap", homebrew: true, npcMode: "all" }) === "sap", "NPC house rule: all");
ok(rules.eligibleMastery({ actorType: "npc", itemMastery: "sap", homebrew: true, npcMode: "feature", npcHasFeature: false }) === null, "NPC house rule: feature required");
const applied = { combatId: "c1", round: 1, turn: 0, combatantId: "cbPC" };
ok(!rules.sourceExpires({ edge: "start", applied }, { kind: "start", combatId: "c1", round: 1, turn: 0, combatantId: "cbPC" }), "not expired in the turn it was applied");
ok(rules.sourceExpires({ edge: "start", applied }, { kind: "start", combatId: "c1", round: 2, turn: 0, combatantId: "cbPC" }), "start edge: expires at attacker's next turn start");
ok(!rules.sourceExpires({ edge: "end", applied }, { kind: "end", combatId: "c1", round: 1, turn: 0, combatantId: "cbPC" }), "end edge: survives the end of the current turn");
ok(rules.sourceExpires({ edge: "end", applied }, { kind: "end", combatId: "c1", round: 2, turn: 0, combatantId: "cbPC" }), "end edge: expires at the end of the next turn");
ok(!rules.sourceExpires({ edge: "start", applied }, { kind: "start", combatId: "c1", round: 2, turn: 1, combatantId: "cbG" }), "other combatant's turn does not expire it");

/* ---------- Flows ---------- */
const { target, attackMsg, damageMsg, fx } = w;

// Sap on hit
const a1 = attackMsg("sap", 18);
await E.onAttackCreated(a1);
ok(fx(goblin, "sap"), "Sap: effect on target after a hit");
ok(a1.flags[MOD].lines[0].mastery === "sap" && a1.flags[MOD].lines[0].status === "applied", "Sap: line on the attack card");

// Sap on miss: nothing
const a2 = attackMsg("sap", 3, ogre);
await E.onAttackCreated(a2);
ok(!fx(ogre, "sap") && !a2.flags[MOD]?.lines, "Sap: nothing on a miss");

// Disadvantage on the sapped creature's next attack, then consumed
const cfg = { subject: { actor: goblin } };
E.onPreRollAttack(cfg);
ok(cfg.disadvantage === true, "Sap: target's next attack has Disadvantage");
await E.onRolledAttack([], { subject: { actor: goblin } });
ok(!fx(goblin, "sap"), "Sap: used up by that attack");

// Out of combat: nothing
combat.started = false;
const a3 = attackMsg("sap", 18);
await E.onAttackCreated(a3);
ok(!fx(goblin, "sap"), "No mastery outside combat");
combat.started = true;

// Automated Masteries 5e active: engine idle
w.mods.wm5e.active = true;
const a4 = attackMsg("sap", 18);
await E.onAttackCreated(a4);
ok(!fx(goblin, "sap"), "Engine idle while Automated Masteries 5e is active");
w.mods.wm5e.active = false;

// Vex and Slow only when damage lands on the attack's target
const v1 = attackMsg("vex", 18);
const dv = damageMsg(v1);
await E.onDamageLanded({ messageId: dv.id, targetUuid: ogre.uuid });
ok(!attacker.effects.some(e => e.flags[MOD]?.mastery === "vex"), "Vex: damage to a different creature does not count");
await E.onDamageLanded({ messageId: dv.id, targetUuid: goblin.uuid });
const vex = attacker.effects.find(e => e.flags[MOD]?.mastery === "vex");
ok(vex && vex.flags[MOD].targetUuid === goblin.uuid, "Vex: effect on attacker, tied to the target");
await E.onDamageLanded({ messageId: dv.id, targetUuid: goblin.uuid });
ok(v1.flags[MOD].lines.length === 1, "Vex: applying damage twice adds one line");

game.user.targets = new Set([{ actor: ogre }]);
const c2 = { subject: { actor: attacker } };
E.onPreRollAttack(c2);
ok(!c2.advantage, "Vex: no Advantage against another creature");
game.user.targets = new Set([{ actor: goblin }]);
const c3 = { subject: { actor: attacker } };
E.onPreRollAttack(c3);
ok(c3.advantage === true, "Vex: Advantage against that creature");
await E.onRolledAttack([], { subject: { actor: attacker } });
ok(!attacker.effects.some(e => e.flags[MOD]?.mastery === "vex"), "Vex: used up by that attack");
game.user.targets = new Set();

const s1 = attackMsg("slow", 18);
await E.onDamageLanded({ messageId: damageMsg(s1).id, targetUuid: goblin.uuid });
const slow = fx(goblin, "slow");
ok(slow?.system?.changes?.[0]?.key === "system.attributes.movement.bonus" && slow.system.changes[0].value === "-10", "Slow: -10 ft to every speed");
const s2 = attackMsg("slow", 18);
await E.onDamageLanded({ messageId: damageMsg(s2).id, targetUuid: goblin.uuid });
ok(goblin.effects.filter(e => e.flags[MOD]?.mastery === "slow").length === 1 && fx(goblin, "slow").flags[MOD].sources.length === 2, "Slow: second hit adds a source, never a second -10");

// Slow missing the attack: nothing
const s3 = attackMsg("slow", 2, ogre);
await E.onDamageLanded({ messageId: damageMsg(s3).id, targetUuid: ogre.uuid });
ok(!fx(ogre, "slow"), "Slow: nothing when the attack missed");

// GM Reject removes only that line's source
const rejectId = s2.flags[MOD].lines[0].id;
await E.rejectLine(s2, rejectId);
ok(s2.flags[MOD].lines[0].status === "rejected" && fx(goblin, "slow").flags[MOD].sources.length === 1, "Reject: removes that hit's Slow only");
await E.rejectLine(s1, s1.flags[MOD].lines[0].id);
ok(!fx(goblin, "slow"), "Reject: last source removed deletes the effect");

// Turn change: expiry and auto-approve
const s4 = attackMsg("slow", 18);
await E.onDamageLanded({ messageId: damageMsg(s4).id, targetUuid: goblin.uuid });
await E.onTurnChange(combat, { round: 1, turn: 0, combatantId: "cbPC" }, { round: 1, turn: 1, combatantId: "cbG" });
ok(fx(goblin, "slow") && s4.flags[MOD].lines[0].status === "applied", "Turn change: still active on the target's turn");
await E.onTurnChange(combat, { round: 1, turn: 2, combatantId: "cbO" }, { round: 2, turn: 0, combatantId: "cbPC" });
ok(!fx(goblin, "slow"), "Turn change: Slow ends at the start of the attacker's next turn");
ok(s4.flags[MOD].lines[0].status === "approved", "Turn change: pending line counts as approved");

// Manual GM button when HP was changed by hand
const s5 = attackMsg("slow", 18);
await E.onDamageLanded({ messageId: damageMsg(s5).id, manual: true });
ok(fx(goblin, "slow"), "Apply weapon mastery button applies Slow without damage application");

// Multiple targets: no mastery, logged as unclear
const mt = new Message({ id: `m${n++}`, type: "attack", item: weapon("sap"), actor: attacker, system: { mastery: "sap", targets: [target(goblin), target(ogre)] }, rolls: [{ total: 18 }] });
messages.push(mt);
await E.onAttackCreated(mt);
ok(logs.some(l => l.level === "unclear" && String(l.msg).startsWith("multi-target:")), "Multiple targets: no mastery, reported as unclear");

// Rejected line is not re-applied by later damage
const s6 = attackMsg("slow", 18, ogre);
const d6 = damageMsg(s6);
await E.onDamageLanded({ messageId: d6.id, targetUuid: ogre.uuid });
await E.rejectLine(s6, s6.flags[MOD].lines[0].id);
await E.onDamageLanded({ messageId: d6.id, targetUuid: ogre.uuid });
ok(!fx(ogre, "slow") && s6.flags[MOD].lines.length === 1, "Rejected mastery stays rejected on later damage");

// Two browsers of the same GM: only the one whose claim sticks acts
const doc = { flags: {}, async setFlag(m, k, v) { const p = k.split("."); let c = (this.flags[m] ??= {}); p.slice(0, -1).forEach(x => c = c[x] ??= {}); c[p.at(-1)] = v; } };
const first = E.claim(doc, "x");
await doc.setFlag(MOD, "claims.x", "other-browser");
ok(await first === false, "Claim lost to another browser: does nothing");
ok(await E.claim(doc, "y") === true, "Claim won: acts");

// Topple: hit adds a line with the DC and a Roll save action; a failed save makes the target Prone; Reject removes it
const t1 = attackMsg("topple", 18, ogre, { system: { mastery: "topple", ability: "str", targets: [target(ogre)] } });
await E.onAttackCreated(t1);
const tl = t1.flags[MOD].lines[0];
ok(tl.mastery === "topple" && tl.save.dc === 13 && tl.actions[0].id === "rollSave", "Topple: DC 8 + 3 Str + 2 PB = 13, GM Roll save action");
w.setSave(9);
await E.runLineAction(t1, tl.id, "rollSave");
ok(ogre.lastSave.ability === "con" && ogre.lastSave.target === 13, "Topple: Constitution save against the DC");
ok(ogre.statuses.has("prone") && /failed/.test(t1.flags[MOD].lines[0].text), "Topple: failed save, Prone");
await E.rejectLine(t1, tl.id);
ok(!ogre.statuses.has("prone"), "Topple: Reject removes the Prone it added");
w.setSave(15);
const t2 = attackMsg("topple", 18, ogre, { system: { mastery: "topple", ability: "dex", targets: [target(ogre)] } });
await E.onAttackCreated(t2);
ok(t2.flags[MOD].lines[0].save.dc === 11, "Topple: DC uses the ability the attack used (Dex +1)");
await E.runLineAction(t2, t2.flags[MOD].lines[0].id, "rollSave");
ok(!ogre.statuses.has("prone") && /made/.test(t2.flags[MOD].lines[0].text), "Topple: made save, no Prone");
ogre.statuses.add("prone");
const t3 = attackMsg("topple", 18, ogre, { system: { mastery: "topple", ability: "str", targets: [target(ogre)] } });
await E.onAttackCreated(t3);
ok(/already Prone/.test(t3.flags[MOD].lines[0].text) && !t3.flags[MOD].lines[0].actions, "Topple: already Prone, no save");
ogre.statuses.delete("prone");

// Graze: miss posts a damage card for the ability modifier; hit does nothing; Reject deletes the card
const g1 = attackMsg("graze", 2, ogre, { system: { mastery: "graze", ability: "str", targets: [target(ogre)] } });
await E.onAttackCreated(g1);
const card = messages.find(m => m.flags?.[MOD]?.extra === "graze");
ok(card?.type === "damage" && card.rolls[0].total === 3 && card.rolls[0].options.type === "slashing", "Graze: 3 slashing damage card on a miss");
ok(/Graze: 3 slashing damage/.test(g1.flags[MOD].lines[0].text), "Graze: line on the attack card");
await E.rejectLine(g1, g1.flags[MOD].lines[0].id);
ok(!messages.includes(card), "Graze: Reject deletes the damage card");
const g2 = attackMsg("graze", 18, ogre, { system: { mastery: "graze", ability: "str", targets: [target(ogre)] } });
await E.onAttackCreated(g2);
ok(!g2.flags[MOD]?.lines, "Graze: nothing on a hit");
attacker.system.abilities.str.mod = 0;
const g3 = attackMsg("graze", 2, ogre, { system: { mastery: "graze", ability: "str", targets: [target(ogre)] } });
await E.onAttackCreated(g3);
ok(!g3.flags[MOD]?.lines, "Graze: nothing when the modifier is 0");
attacker.system.abilities.str.mod = 3;

// Cleave damage: a positive ability modifier is dropped, a negative one stays; only for the Cleave card
const cleaveCard = new Message({ id: "cc1", type: "usage", flags: { [MOD]: { extra: "cleave" } } }); messages.push(cleaveCard);
const ev = { target: { closest: () => ({ dataset: { messageId: "cc1" } }) } };
let cfg2 = { event: ev, rolls: [{ base: true, parts: ["1d12", "@mod"], data: { mod: 3 } }] };
E.onPreRollDamage(cfg2);
ok(cfg2.rolls[0].parts.join() === "1d12", "Cleave damage: positive modifier dropped");
cfg2 = { event: ev, rolls: [{ base: true, parts: ["1d12", "@mod"], data: { mod: -1 } }] };
E.onPreRollDamage(cfg2);
ok(cfg2.rolls[0].parts.join() === "1d12,@mod", "Cleave damage: negative modifier kept");
const normal = new Message({ id: "nc1", type: "usage" }); messages.push(normal);
cfg2 = { event: { target: { closest: () => ({ dataset: { messageId: "nc1" } }) } }, rolls: [{ base: true, parts: ["1d12", "@mod"], data: { mod: 3 } }] };
E.onPreRollDamage(cfg2);
ok(cfg2.rolls[0].parts.join() === "1d12,@mod", "Normal damage: modifier untouched");

// Nick: only other equipped Light weapons with an attack
const lw = (id, props, equipped = true) => ({ id, type: "weapon", name: id, system: { properties: new Set(props), equipped, activities: [{ type: "attack" }] } });
const nickActor = { items: [lw("dagger", ["lgt"]), lw("shortsword", ["lgt"]), lw("longsword", []), lw("sickle", ["lgt"], false)] };
const picks = E.nickWeapons(nickActor, { id: "dagger" }).map(i => i.id);
ok(picks.join() === "shortsword", "Nick: other equipped Light weapon only");

// Once per turn key
ok(rules.turnKey({ combatId: "c1", round: 2, turn: 1 }) === "c1.2.1" && rules.turnKey(null) === null, "turn key for once-per-turn");

// No GM online: the job is skipped and logged to usedtp Logger
game.users.get("gm").active = false;
await E.askGM("damage", { messageId: "x", targetUuid: goblin.uuid });
ok(logs.some(l => l.level === "warn" && /no GM online/.test(l.msg)), "No GM online: logged to usedtp Logger");
game.users.get("gm").active = true;

// Automated Conditions 5e active: detected, GM warned once, logged to usedtp Logger
ok(!E.conditionsModuleActive(), "Automated Conditions 5e off: not reported");
w.mods.ac5e.active = true;
const notes = [];
const oldWarn = ui.notifications.warn;
ui.notifications.warn = m => notes.push(m);
ok(E.conditionsModuleActive(), "Automated Conditions 5e on: detected");
E.warnIfOtherEngine();
E.warnIfOtherEngine();
ok(notes.length === 1, "Automated Conditions 5e on: GM warned once");
ok(logs.some(l => l.level === "warn" && /Automated Conditions 5e/.test(l.msg)), "Automated Conditions 5e on: logged to usedtp Logger");
ui.notifications.warn = oldWarn;
w.mods.ac5e.active = false;

/* ---------- Self-test: house rules off in memory for the run ---------- */
{
  const club = { type: "weapon", name: "Club", parent: goblin, system: { mastery: "slow" } };
  const npcAttack = { type: "attack", system: {}, getAssociatedItem: () => club, getAssociatedActor: () => goblin };
  Object.assign(settings, { homebrew: true, npcMasteries: "all" });
  ok(E.masteryFor(npcAttack) === "slow", "house rules on: NPC uses its weapon mastery");
  E.forcePhbRules(true);
  ok(E.masteryFor(npcAttack) === null, "self-test: PHB only, so the NPC house rule is off");
  ok(settings.homebrew === true, "self-test: the world setting is not written");
  E.forcePhbRules(false);
  ok(E.masteryFor(npcAttack) === "slow", "after the self-test: house rules apply again");
  Object.assign(settings, { homebrew: false, npcMasteries: "off" });
}

console.log(`engine tests: ${pass} passed`);

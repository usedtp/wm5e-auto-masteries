// GM requests and Reject: the active GM acts only on what the sending player owns, and Reject only reverses
// what belongs to the attack card (WM-1, WM-2). Names are escaped before they go into HTML (WM-5).
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setupWorld, fastTime, MOD } from "./helpers/world.mjs";

const w = setupWorld();
const { attacker, goblin, ogre, messages, Message } = w;
beforeEach(t => fastTime(t)); // the engine's 400 ms claim wait runs on fake time
const E = await import("../scripts/engine/engine.mjs");
const { esc } = await import("../scripts/shared.mjs");
E.registerGMRequests();

/** Run fn as a user, then go back to the GM. */
async function as(uid, fn) {
  w.setUser(uid);
  try { return await fn(); } finally { w.setUser("gm"); }
}
const refused = name => w.at("warn").some(l => l.msg === `GM request ${name} not run: invalid`);
const effectOn = async (actor, mastery, source = {}) => (await actor.createEmbeddedDocuments("ActiveEffect", [{ name: mastery, flags: { [MOD]: { mastery, sources: [{ id: "s1", ...source }] } } }]))[0];

test("consume: a player cannot delete an effect on a creature they do not own", async () => {
  const slow = await effectOn(goblin, "slow");
  const sap = await effectOn(goblin, "sap");
  assert.equal(await as("p1", () => E.askGM("consume", { effectUuid: sap.uuid })), null);
  assert.equal(await as("p1", () => E.askGM("consume", { effectUuid: slow.uuid })), null);
  assert.ok(goblin.effects.includes(sap) && goblin.effects.includes(slow));
  assert.ok(refused("consume"));
});

test("consume: never deletes a document that is not a Sap or Vex effect", async () => {
  assert.equal(await as("p1", () => E.askGM("consume", { effectUuid: attacker.uuid })), null);
  assert.ok(!w.deleted.includes(attacker.uuid));
});

test("consume: a player's own Vex is removed", async () => {
  const vex = await effectOn(attacker, "vex");
  assert.equal(await as("p1", () => E.askGM("consume", { effectUuid: vex.uuid })), true);
  assert.ok(!attacker.effects.includes(vex));
});

test("damage: refused for a creature the player does not own, and manual is not accepted", async () => {
  const attack = w.attackMsg("slow", 18);
  const dmg = w.damageMsg(attack);
  assert.equal(await as("p1", () => E.askGM("damage", { messageId: dmg.id, targetUuid: goblin.uuid })), null);
  assert.equal(await as("p1", () => E.askGM("damage", { messageId: dmg.id, targetUuid: attacker.uuid, manual: true })), null);
  assert.ok(!w.fx(goblin, "slow")?.flags[MOD].sources.some(s => s.messageId === attack.id));
  await E.askGM("damage", { messageId: dmg.id, targetUuid: goblin.uuid });
  assert.ok(w.fx(goblin, "slow").flags[MOD].sources.some(s => s.messageId === attack.id), "the GM's own request still applies Slow");
});

test("nickLine: the GM finds the sender's Nick cards; payload ids are not accepted", async () => {
  const attack = w.attackMsg("nick", 18);
  const unrelated = new Message({ id: "keep1", type: "usage" }); messages.push(unrelated);
  assert.equal(await as("p1", () => E.askGM("nickLine", { messageId: attack.id, ids: [unrelated.id] })), null);
  const mine = new Message({ id: "nick1", type: "attack", author: game.users.get("p1"), item: { name: "Dagger" }, flags: { [MOD]: { extra: "nick", fromId: attack.id } } });
  const theirs = new Message({ id: "nick2", type: "attack", author: game.users.get("p2"), flags: { [MOD]: { extra: "nick", fromId: attack.id } } });
  messages.push(mine, theirs);
  assert.equal(await as("p2", () => E.askGM("nickLine", { messageId: attack.id })), null, "p2 does not own the attacker");
  assert.equal(await as("p1", () => E.askGM("nickLine", { messageId: attack.id })), true);
  const line = attack.flags[MOD].lines[0];
  assert.deepEqual(line.undo.ids, ["nick1"]);
  assert.match(line.text, /Dagger/);
  assert.equal(line.undo.clearFlag.actorUuid, attacker.uuid);
});

test("Reject: forged undo targets are skipped and logged", async () => {
  const attack = w.attackMsg("sap", 18, goblin);
  const otherSlow = await effectOn(ogre, "slow", { messageId: "other-card" });
  const bystander = new Message({ id: "bystander", type: "usage" }); messages.push(bystander);
  await goblin.setFlag(MOD, "cleaveTurn", "c1.1.0");
  ogre.statuses.add("prone");
  const token = { uuid: "Scene.s.Token.t9", x: 0, y: 0, parent: { grid: { size: 100 } }, async update(c) { Object.assign(this, c); } };
  w.docs.set(token.uuid, token);
  const forged = [
    { id: "s1", mastery: "slow", status: "applied", effectUuid: otherSlow.uuid },
    { id: "l2", mastery: "graze", status: "applied", undo: { type: "message", messageId: bystander.id } },
    { id: "l3", mastery: "cleave", status: "applied", undo: { type: "messages", ids: [bystander.id], clearFlag: { actorUuid: goblin.uuid, key: "cleaveTurn" } } },
    { id: "l4", mastery: "topple", status: "applied", undo: { type: "status", actorUuid: ogre.uuid, status: "prone" } },
    { id: "l5", mastery: "push", status: "applied", undo: { type: "move", tokenUuid: token.uuid, x: 5000, y: 5000 } }
  ];
  await as("p1", () => attack.setFlag(MOD, "lines", forged));
  for (const l of forged) await E.rejectLine(attack, l.id);
  assert.ok(ogre.effects.includes(otherSlow), "effect from another card kept");
  assert.ok(messages.includes(bystander), "unrelated chat card kept");
  assert.equal(goblin.getFlag(MOD, "cleaveTurn"), "c1.1.0", "another actor's flag kept");
  assert.ok(ogre.statuses.has("prone"), "status on a creature that is not the target kept");
  assert.equal(token.x, 0, "token that is not the target not moved");
  assert.ok(w.at("warn").filter(l => /^Reject skipped/.test(l.msg)).length >= 5);
  ogre.statuses.delete("prone");
});

test("Reject: real lines are still reversed", async () => {
  const attack = w.attackMsg("graze", 2, ogre, { system: { mastery: "graze", ability: "str", targets: [w.target(ogre)] } });
  await E.onAttackCreated(attack);
  const card = messages.find(m => m.flags?.[MOD]?.attackId === attack.id);
  await E.rejectLine(attack, attack.flags[MOD].lines[0].id);
  assert.ok(!messages.includes(card));
});

test("extra attack query: only a GM may ask, and only for this user's weapon", async () => {
  const activity = { uuid: "Act.x", type: "attack", item: { isOwner: false } };
  w.docs.set(activity.uuid, activity);
  const data = { activityUuid: activity.uuid, tokenUuid: null, extra: "cleave", fromId: "m1" };
  assert.equal(await E.onExtraAttackQuery(data, { user: game.users.get("p2") }), null);
  assert.equal(await E.onExtraAttackQuery(data, { user: game.users.get("gm") }), null);
  assert.equal(await E.onExtraAttackQuery({ ...data, extra: "evil" }, { user: game.users.get("gm") }), null);
  assert.ok(w.at("warn").some(l => /not asked by a GM/.test(l.msg)));
});

test("esc: names are escaped before they go into HTML", () => {
  assert.equal(esc(`<img src=x onerror="alert('x')">&`), "&lt;img src=x onerror=&quot;alert(&#x27;x&#x27;)&quot;&gt;&amp;");
  assert.equal(esc(null), "");
});

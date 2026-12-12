// Push moving the target token (scripts/engine/masteries/push.mjs) and asking the player (scripts/engine/prompt.mjs),
// on a small square-grid scene from tests/helpers/world.mjs. The path geometry itself is in push.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { setupWorld, MOD } from "./helpers/world.mjs";

const { applyPush } = await import("../scripts/engine/masteries/push.mjs");
const { ask, askerFor, PROMPT_MS } = await import("../scripts/engine/prompt.mjs");

/** Attacker at column 1, goblin at column 2, row 5: a push goes east. tokens: w => { id: [col, row, actor] }. */
function setup(t, { tokens, walls, viewed, rules = {} } = {}) {
  const w = setupWorld({ t });
  Object.assign(w.settings, rules, Object.keys(rules).length ? { homebrew: true } : {});
  const s = w.pushScene({ tokens: tokens?.(w) ?? { A: [1, 5, w.attacker], G: [2, 5, w.goblin] }, walls, viewed });
  const msg = w.attackMsg("push", 20, w.goblin, { speaker: { token: "A" } });
  const push = (target = w.goblin, tid = "G") => applyPush({ id: "l1", attackMessage: msg, attacker: w.attacker, target: { token: s.tok(tid)?.uuid, name: target.name }, targetActor: target, stamp: 1 });
  const line = () => msg.flags[MOD]?.lines?.at(-1);
  const moved = () => w.updates.filter(u => u.uuid === s.tok("G")?.uuid).map(u => u.changes);
  return { w, s, msg, push, line, moved };
}

test("PHB: the attacker is asked how far, 10 ft first, and the goblin moves 10 ft east", async t => {
  const { w, push, line, moved } = setup(t);
  w.dialog.answers.push("10");
  await push();
  assert.deepEqual(w.dialog.asked[0].config.buttons.map(b => b.action), ["10", "5", "0"]);
  assert.deepEqual(moved(), [{ x: 400, y: 500 }]);
  assert.equal(line().text, "Push: Goblin pushed 10 ft straight away.");
  assert.deepEqual(line().undo, { type: "move", tokenUuid: "Scene.s1.Token.G", x: 200, y: 500 });
});

test("choosing None leaves the goblin where it is", async t => {
  const { w, push, line, moved } = setup(t);
  w.dialog.answers.push("0");
  await push();
  assert.deepEqual(moved(), []);
  assert.equal(line().status, "approved");
});

test("no answer pushes the full distance", async t => {
  const { w, push, moved } = setup(t);
  w.dialog.answers.push(null);
  await push();
  assert.deepEqual(moved(), [{ x: 400, y: 500 }]);
});

test("full-push house rule: no question, 10 ft", async t => {
  const { w, push, moved } = setup(t, { rules: { pushFull: true } });
  await push();
  assert.equal(w.dialog.asked.length, 0);
  assert.deepEqual(moved(), [{ x: 400, y: 500 }]);
});

test("a wall after the first square leaves only 5 ft to offer", async t => {
  const { w, push, moved } = setup(t, { walls: [[400, 400, 400, 700]] });
  w.dialog.answers.push("5");
  await push();
  assert.deepEqual(w.dialog.asked[0].config.buttons.map(b => b.action), ["5", "0"]);
  assert.deepEqual(moved(), [{ x: 300, y: 500 }]);
});

test("another token in the first square: no room, nothing moves", async t => {
  const { w, push, line, moved } = setup(t, { tokens: w => ({ A: [1, 5, w.attacker], G: [2, 5, w.goblin], O: [3, 5, w.ogre] }) });
  await push();
  assert.equal(w.dialog.asked.length, 0);
  assert.deepEqual(moved(), []);
  assert.equal(line().text, "Push: no room to push Goblin.");
});

test("the scene edge counts as blocked", async t => {
  const { push, line } = setup(t, { tokens: w => ({ A: [8, 5, w.attacker], G: [9, 5, w.goblin] }) });
  await push();
  assert.equal(line().text, "Push: no room to push Goblin.");
});

test("a Huge target is too large to push", async t => {
  const { w, push, line, moved } = setup(t);
  w.goblin.system.traits = { size: "huge" };
  await push();
  assert.match(line().text, /too large to push \(huge\)/);
  assert.deepEqual(moved(), []);
});

test("direction house rule: the attacker picks north", async t => {
  const { w, push, line, moved } = setup(t, { rules: { pushDirection: true, pushFull: true } });
  w.dialog.answers.push("N");
  await push();
  assert.deepEqual(moved(), [{ x: 200, y: 300 }]);
  assert.match(line().text, /to the N/);
});

test("slide house rule: blocked straight, it slides 45 degrees", async t => {
  const { w, push, line, moved } = setup(t, { rules: { pushSlide: true, pushFull: true }, walls: [[300, 520, 300, 580]] });
  await push();
  assert.equal(moved().length, 1);
  assert.match(line().text, /sliding 45 degrees/);
});

test("the GM viewing another scene: no push, the card says why", async t => {
  const { push, line, moved } = setup(t, { viewed: false });
  await push();
  assert.deepEqual(moved(), []);
  assert.equal(line().text, "Push: the GM must be viewing this scene to push Goblin.");
});

test("no attacker token on the scene: a warning, no line", async t => {
  const { w, push, line } = setup(t, { tokens: w => ({ G: [2, 5, w.goblin] }) });
  assert.equal(await push(), null);
  assert.equal(line(), undefined);
  assert.ok(w.logged.some(e => e.level === "warn" && e.msg === "push needs both tokens on one scene"));
});

// prompt.mjs
test("the player who rolled answers the attacker's choices", () => {
  setupWorld();
  const p1 = { name: "Player", active: true, isGM: false };
  assert.equal(askerFor({ author: p1 }), p1);
});

test("a GM's or an offline player's attack is answered by this user", () => {
  setupWorld();
  assert.equal(askerFor({ author: { active: true, isGM: true } }), game.user);
  assert.equal(askerFor({ author: { active: false, isGM: false } }), game.user);
});

test("ask asks the user's own browser and keeps the window open on close", async t => {
  const w = setupWorld({ t });
  w.dialog.answers.push("away");
  const user = game.users.get("p1");
  assert.equal(await ask(user, { title: "T", content: "C", buttons: [] }), "away");
  assert.equal(w.dialog.asked[0].user, user);
  assert.equal(w.dialog.asked[0].config.rejectClose, false);
});

test("ask falls back to DialogV2.wait where query is missing", async t => {
  const w = setupWorld({ t });
  delete foundry.applications.api.DialogV2.query;
  w.dialog.answers.push("5");
  assert.equal(await ask(game.user, { title: "T", content: "C", buttons: [] }), "5");
});

test("no answer in 60 s gives null", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const w = setupWorld();
  w.dialog.answers.push("never");
  const p = ask(game.user, { title: "T", content: "C", buttons: [] });
  await w.settle();
  t.mock.timers.tick(PROMPT_MS);
  assert.equal(await p, null);
});

test("a failed question gives null and a warning", async t => {
  const w = setupWorld({ t });
  w.dialog.answers.push(new Error("closed"));
  assert.equal(await ask(game.user, { title: "T", content: "C", buttons: [] }), null);
  assert.ok(w.logged.some(e => e.level === "warn" && e.msg === "push prompt failed"));
});

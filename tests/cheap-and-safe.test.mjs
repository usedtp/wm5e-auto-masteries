// Card buttons act once per click while their action runs (WM-12); claims reuse one key per combat and line
// approvals go out in one write (WM-9).
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setupWorld, fastTime, MOD } from "./helpers/world.mjs";

const w = setupWorld();
const { ogre, combat, attackMsg, target, messages } = w;
beforeEach(t => fastTime(t)); // the engine's 400 ms claim wait runs on fake time
const E = await import("../scripts/engine/engine.mjs");

// Just enough DOM for the card: elements, append, a class query, a click listener and the disabled state.
class El {
  constructor() { this.children = []; this.className = ""; this.textContent = ""; this.listeners = {}; this.disabled = false; }
  append(...c) { this.children.push(...c); }
  addEventListener(n, f) { this.listeners[n] = f; }
  querySelector(sel) {
    const cls = sel.replace(/^\./, "");
    for (const c of this.children) {
      if (String(c.className).split(" ").includes(cls)) return c;
      const d = c.querySelector?.(sel); if (d) return d;
    }
    return null;
  }
}
globalThis.document = { createElement: () => new El() };
const ev = { preventDefault() {}, stopPropagation() {} };

test("WM-12: a double click on Roll save rolls the Topple save once; the button is disabled while it runs", async () => {
  const card = attackMsg("topple", 18, ogre, { system: { mastery: "topple", ability: "str", targets: [target(ogre)] } });
  await E.onAttackCreated(card);
  let rolls = 0;
  const roll = ogre.rollSavingThrow;
  ogre.rollSavingThrow = async c => { rolls++; await new Promise(r => setTimeout(r, 20)); return roll.call(ogre, c); };
  const html = new El();
  E.renderMasteryUI(card, html);
  const btn = html.querySelector(".wm5eam-action-rollSave");
  assert.ok(btn && !btn.disabled);
  const first = btn.listeners.click(ev);
  assert.equal(btn.disabled, true, "disabled while the save rolls");
  const again = new El();
  E.renderMasteryUI(card, again);
  assert.equal(again.querySelector(".wm5eam-action-rollSave").disabled, true, "a re-rendered card keeps it disabled");
  await btn.listeners.click(ev);
  await first;
  assert.equal(rolls, 1, "one save for two clicks");
  assert.equal(btn.disabled, false, "enabled again when done");
  ogre.rollSavingThrow = roll;
});

test("WM-9: the turn claim overwrites one key on the combat instead of adding one per turn", async () => {
  combat.flags[MOD] = {};
  for (const turn of [1, 2, 0]) await E.onTurnChange(combat, { round: 1, turn: turn - 1, combatantId: "cbPC" }, { round: 1, turn, combatantId: "cbG" });
  assert.deepEqual(Object.keys(combat.flags[MOD].claims ?? {}), ["turn"]);
  assert.match(combat.flags[MOD].claims.turn, /^1-0:/, "the key names the latest turn");
});

test("WM-9: pending lines on many cards are approved in one write", async () => {
  const applied = { combatId: "c1", round: 1, turn: 0, combatantId: "cbPC" };
  const cards = [1, 2, 3].map(i => {
    const m = new w.Message({ id: `bulk${i}`, type: "attack", flags: { [MOD]: { lines: [{ id: `l${i}`, status: "applied", applied }] } } });
    messages.push(m);
    return m;
  });
  const calls = [];
  ChatMessage.implementation.updateDocuments = async updates => {
    calls.push(updates);
    for (const u of updates) messages.find(c => c.id === u._id).flags[MOD].lines = u[`flags.${MOD}.lines`];
  };
  try { await E.onCombatEnd(combat); } finally { delete ChatMessage.implementation.updateDocuments; }
  assert.equal(calls.length, 1, "one write");
  assert.ok(["bulk1", "bulk2", "bulk3"].every(id => calls[0].some(u => u._id === id)));
  assert.ok(cards.every(c => c.flags[MOD].lines[0].status === "approved"));
});

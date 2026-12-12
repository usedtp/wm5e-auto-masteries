// Error and Unclear bar on weapon cards: which cards get it, what a report carries, and that it reaches usedtp Logger.
import test from "node:test";
import assert from "node:assert/strict";
import { loadModule, MOD, El } from "./helpers/module.mjs";

const env = await loadModule({
  modules: { wm5e: { id: "wm5e", active: true } },
  beforeInit: () => game.settings.register("wm5e", "autoMasteries", { scope: "user", config: true, default: true })
});
const { isWeaponRoll, reportContext, onRenderChatMessage, sendReport } = await import("../scripts/report.mjs");

const actor = { name: "Test Fighter", uuid: "Actor.a1", system: { traits: { weaponProf: { mastery: { value: new Set(["longsword"]) } } } } };
const weapon = { type: "weapon", name: "Longsword", uuid: "Item.w1", parent: actor, system: { mastery: "sap", type: { baseItem: "longsword" } } };
const spell = { type: "spell", name: "Fire Bolt" };
// A dnd5e chat message as report.mjs reads it.
const msg = (type, item, extra = {}) => ({
  id: `m-${type}-${item?.type}`, type, system: { mastery: "sap", targets: [{}], ...extra.system }, flags: extra.flags ?? {},
  getAssociatedItem: () => item, getAssociatedActor: () => actor
});
const card = () => { const html = new El("li"); const content = new El("div"); content.className = "message-content"; html.append(content); return { html, content }; };
const reports = () => env.logged.filter(e => e.module === MOD && e.level === "report");
const click = async (button) => { await button.listeners.click({ preventDefault() {}, stopPropagation() {} }); await env.settle(); };

test("weapon attack and damage cards qualify; spell attacks and save cards do not", () => {
  assert.ok(isWeaponRoll(msg("attack", weapon)));
  assert.ok(isWeaponRoll(msg("damage", weapon)));
  assert.ok(!isWeaponRoll(msg("attack", spell)));
  assert.ok(!isWeaponRoll(msg("save", weapon)));
});

test("the report context has the weapon, masteries, wm5e state, targets and engine lines", () => {
  const ctx = reportContext(msg("attack", weapon, { flags: { wm5e: { applied: "sap" }, [MOD]: { lines: [{ id: "l1", mastery: "sap", status: "rejected", text: "Sap: line" }] } } }));
  assert.equal(ctx.weapon, "Longsword");
  assert.equal(ctx.weaponMastery, "sap");
  assert.equal(ctx.baseItem, "longsword");
  assert.equal(ctx.knowsMastery, true);
  assert.equal(ctx.attackMastery, "sap");
  assert.equal(ctx.wm5eActed, true);
  assert.equal(ctx.autoTrigger, true);
  assert.equal(ctx.targets, 1);
  assert.equal(ctx.lines[0].status, "rejected");
  assert.equal(typeof ctx.engine, "string");
});

const { html, content } = card();
const m = msg("attack", weapon);

test("the bar is added once per card, with prompt, Error and Unclear", () => {
  onRenderChatMessage(m, html);
  onRenderChatMessage(m, html);
  const bars = content.children.filter(c => c.className === "wm5eam-report");
  assert.equal(bars.length, 1);
  assert.equal(bars[0].children.map(c => c.textContent).join("|"), "WM5EAM.report.prompt|WM5EAM.report.error|WM5EAM.report.unclear");
});

test("Error sends the ticked choice, the comment and the weapon to usedtp Logger, and the player sees the outcome", async () => {
  env.dialogAnswer = { choices: ["expectedNone"], comment: "test comment" };
  await click(content.children[0].children[1]);
  const r = reports().at(-1);
  assert.equal(r?.msg, "error");
  assert.equal(r.data.comment, "test comment");
  assert.equal(r.data.context.choices[0], "expectedNone");
  assert.equal(r.data.context.weapon, "Longsword");
  assert.ok(env.notes.some(n => n.message === "WM5EAM.report.logged"));
});

test("Unclear sends category unclear", async () => {
  env.dialogAnswer = { choices: [], comment: "" };
  await click(content.children[0].children[2]);
  assert.equal(reports().at(-1)?.msg, "unclear");
});

// WM-16: a report that was not kept says so and never claims "queued".
for (const outcome of ["rejected", "not-saved", undefined]) {
  test(`report outcome ${outcome}: the player sees not saved`, async t => {
    const logger = env.loggerFor(MOD);
    const report = logger.report;
    logger.report = async () => outcome;
    t.after(() => { logger.report = report; });
    const n = env.notes.length;
    await sendReport("error", m);
    assert.deepEqual(env.notes.slice(n).map(x => x.message), ["WM5EAM.report.notSaved"]);
  });
}

test("with the setting off, no bar", async () => {
  await game.settings.set(MOD, "reportButtons", false);
  const c = card();
  onRenderChatMessage(m, c.html);
  await game.settings.set(MOD, "reportButtons", true);
  assert.equal(c.content.children.length, 0);
});

test("a spell card gets no bar", () => {
  const c = card();
  onRenderChatMessage(msg("attack", spell), c.html);
  assert.equal(c.content.children.length, 0);
});

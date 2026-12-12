// GM control of Automated Masteries 5e's per-user auto-trigger setting (wm5e.autoMasteries), seen from a player.
import test from "node:test";
import assert from "node:assert/strict";
import { loadModule, MOD } from "./helpers/module.mjs";

const env = await loadModule({
  me: "p1",
  modules: { wm5e: { id: "wm5e", active: true } },
  // wm5e registers its user-scope setting in its own init, default off
  beforeInit: () => game.settings.register("wm5e", "autoMasteries", { scope: "user", config: true, default: false })
});
const def = () => game.settings.settings.get("wm5e.autoMasteries");
const wm5eWrites = () => env.settingWrites.filter(w => w.key === "wm5e.autoMasteries");

test("the default mode turns the player's auto-trigger on once and hides the checkbox", () => {
  assert.equal(game.settings.get("wm5e", "autoMasteries"), true);
  assert.equal(wm5eWrites().length, 1);
  assert.equal(def().config, false);
});

test("applying the same mode again with the value already in sync writes nothing", async () => {
  const before = wm5eWrites().length;
  await game.settings.set(MOD, "autoTrigger", "on"); // onChange applies it
  await env.settle();
  assert.equal(wm5eWrites().length, before);
});

test("the GM's off mode turns the player's auto-trigger off", async () => {
  await game.settings.set(MOD, "autoTrigger", "off");
  await env.settle();
  assert.equal(game.settings.get("wm5e", "autoMasteries"), false);
});

test("players mode shows the checkbox again and keeps the player's value", async () => {
  await game.settings.set(MOD, "autoTrigger", "players");
  await env.settle();
  assert.equal(def().config, true);
  assert.equal(game.settings.get("wm5e", "autoMasteries"), false);
});

// Table Rules support: the house-rule settings move to the hub's window only while it is on, and the four house
// rules register there. The module loads with the hub on and its register failing, then the tests call the
// engine's two functions directly.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadModule, MOD } from "./helpers/module.mjs";

const lang = JSON.parse(fs.readFileSync(new URL("../lang/en.json", import.meta.url)));
const KEYS = ["homebrew", "pushDirection", "pushSlide", "pushFull", "npcMasteries"];
const hub = { id: "table-rules", active: true, got: null, boom: true,
  api: { register: (m, d) => { if (hub.boom) throw new Error("hub broke"); hub.got = [m, d]; } } };
const env = await loadModule({
  modules: { "table-rules": hub },
  beforeInit: () => { game.i18n.localize = k => lang[k] ?? k; } // KIT-GAP: localize with this module's lang file
});
const engine = await import("../scripts/engine/engine.mjs");
const def = k => game.settings.settings.get(`${MOD}.${k}`);

test("a hub register failure at setup reaches the logger", () => {
  const e = env.errors("table rules register failed").at(-1);
  assert.equal(e?.err?.message, "hub broke");
});

test("hub on: the settings leave this module's page and stay world settings", () => {
  assert.ok(KEYS.every(k => def(k).config === false));
  assert.ok(KEYS.every(k => def(k).scope === "world"));
});

test("hub on: registers the four house rules under the real allow key, localized", () => {
  hub.boom = false;
  engine.registerWithHub();
  const [id, d] = hub.got;
  assert.equal(id, MOD);
  assert.equal(d.allowKey, "homebrew");
  assert.deepEqual(d.rules.map(r => r.key), KEYS.slice(1));
  assert.ok(d.rules.every(r => def(r.key)));
  assert.ok(d.rules.every(r => r.phb.startsWith("PHB: ") && !r.label.startsWith("WM5EAM") && !r.hint.startsWith("WM5EAM")));
  assert.deepEqual(Object.keys(d.rules[3].choices), Object.keys(def("npcMasteries").choices));
});

test("hub off: the settings show on this module's page and nothing registers", () => {
  hub.active = false; hub.got = null;
  engine.registerEngineSettings();
  engine.registerWithHub();
  assert.ok(KEYS.every(k => def(k).config === true));
  assert.equal(hub.got, null);
});

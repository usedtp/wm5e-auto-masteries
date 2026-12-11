// Table Rules support: settings move to the hub's window only while it is on, and the four house rules register.
import assert from "node:assert/strict";
import fs from "node:fs";

const MOD = "wm5e-auto-masteries";
const lang = JSON.parse(fs.readFileSync(new URL("../lang/en.json", import.meta.url)));
let hubActive = false, boom = false;
const defs = new Map(), errors = [];
let got = null;
const logger = { error: (m, e) => errors.push([m, e]), info() {}, warn() {}, unclear() {}, debug() {}, async guard(l, fn) { try { return await fn(); } catch (err) { this.error(`${l} failed`, err); return undefined; } } };
const hooks = {};
globalThis.Hooks = { on: (n, f) => (hooks[n] ??= []).push(f), once: (n, f) => (hooks[n] ??= []).push(f) };
globalThis.CONFIG = { DND5E: { weaponMasteries: {} } };
globalThis.foundry = { utils: {} };
globalThis.ui = { notifications: { warn() {}, error() {} } };
globalThis.game = {
  modules: { get: id => id === "table-rules" ? { active: hubActive, api: { register: (m, d) => { if (boom) throw new Error("hub broke"); got = [m, d]; } } } : id === "usedtp-logger" ? { api: { register: () => logger } } : null },
  settings: { register: (m, k, d) => defs.set(k, d), get: () => false },
  i18n: { localize: k => lang[k] ?? k }
};

// The logger adapter (scripts/diag.mjs, logger 1.9.0+) reaches usedtp Logger through globalThis.UsedtpLogger.
globalThis.UsedtpLogger = { forModule: (id, o) => game.modules.get("usedtp-logger").api.register(id, o) };
await import("../scripts/main.mjs");
const engine = await import("../scripts/engine/engine.mjs");
const KEYS = ["homebrew", "pushDirection", "pushSlide", "pushFull", "npcMasteries"];
let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; };

// Fallback: hub off, the settings show on this module's page as before.
engine.registerEngineSettings();
ok(KEYS.every(k => defs.get(k).config === true), "hub off: config true");
engine.registerWithHub();
ok(got === null, "hub off: nothing registered");

hubActive = true;
engine.registerEngineSettings();
ok(KEYS.every(k => defs.get(k).config === false), "hub on: config false");
ok(KEYS.every(k => defs.get(k).scope === "world"), "values stay in world settings");

await Promise.all(hooks.setup.map(f => f()));
const [id, def] = got;
ok(id === MOD && def.allowKey === "homebrew", "registers with the real allow key");
assert.deepEqual(def.rules.map(r => r.key), KEYS.slice(1)); pass++;
ok(def.rules.every(r => defs.has(r.key)), "every rule key is a real setting");
ok(def.rules.every(r => r.phb.startsWith("PHB: ") && !r.label.startsWith("WM5EAM") && !r.hint.startsWith("WM5EAM")), "localized text");
assert.deepEqual(Object.keys(def.rules[3].choices), Object.keys(defs.get("npcMasteries").choices)); pass++;

boom = true;
await Promise.all(hooks.setup.map(f => f()));
ok(errors.some(e => e[0] === "table rules register failed" && e[1].message === "hub broke"), "a failure reaches the logger");
console.log(`table rules support: ${pass} checks passed`);

// A small dnd5e world for engine tests, built on the shared usedtp test kit v2 (installWorld, usedtp-logger/test-kit).
// The kit gives users, settings, hooks, queries (with the real sender), notifications, the logger with unclear(),
// and UsedtpLogger.gm (the real GM request helper).
// KIT-GAP: the dnd5e parts below (attack, damage and usage cards and how dnd5e links them, toggleStatusEffect,
// rollSavingThrow, DamageRoll) are not in the kit. The engine reads them from plain objects, so they stay here.
import { installWorld } from "usedtp-logger/test-kit";

export const MOD = "wm5e-auto-masteries";

function setPath(obj, key, value) {
  const p = key.split(".");
  let c = obj;
  for (const x of p.slice(0, -1)) c = c[x] ??= {};
  c[p.at(-1)] = structuredClone(value);
}

function unsetPath(obj, key) {
  const p = key.split(".");
  let c = obj;
  for (const x of p.slice(0, -1)) { c = c?.[x]; if (!c) return; }
  delete c[p.at(-1)];
}

/**
 * @param {object} [o]
 * @param {string} [o.me]  game.user id: "gm" (default) or "p1"
 * @param {import("node:test").TestContext} [o.t]  fake time for this test (see fastTime)
 * The GM requests are usedtp Logger's real ones (UsedtpLogger.gm); a request from a player reaches the GM's
 * handler through the kit's env.query with that player as the sender.
 * @returns the kit env plus: attacker, goblin, ogre, combat, messages, docs, settings, mods, logs,
 *          Actor, Message, attackMsg, damageMsg, fx, setSave
 */
export function setupWorld(o = {}) {
  const env = installWorld({
    users: [{ id: "gm", name: "GM", isGM: true }, { id: "p1", name: "Player" }, { id: "p2", name: "Other player" }],
    me: o.me ?? "gm",
    modules: {
      wm5e: { id: "wm5e", active: false },
      "automated-conditions-5e": { id: "automated-conditions-5e", active: false, version: "14.611.2.3" },
      "table-rules": { id: "table-rules", active: false }
    }
  });
  const docs = new Map();
  const messages = [];
  let n = 0;
  const id = p => `${p}${n++}`;

  // The engine reads its settings with game.settings.get; tests change them here.
  const settings = { homebrew: false, npcMasteries: "off", pushDirection: false, pushSlide: false, pushFull: false };
  const get = game.settings.get;
  game.settings.get = (m, k) => (m === MOD && k in settings ? settings[k] : get(m, k));

  for (const u of game.users.contents) {
    Object.defineProperty(u, "isActiveGM", { get() { return game.users.activeGM?.id === this.id; }, configurable: true });
    Object.defineProperty(u, "isSelf", { get() { return game.user === this; }, configurable: true });
    u.targets ??= new Set();
  }

  const flagsOf = doc => ({
    getFlag(m, k) { return k.split(".").reduce((c, x) => c?.[x], doc.flags?.[m]); },
    async setFlag(m, k, v) { setPath((doc.flags ??= {})[m] ??= {}, k, v); return doc; },
    async unsetFlag(m, k) { unsetPath(doc.flags?.[m] ?? {}, k); return doc; }
  });

  class Effect {
    constructor(parent, data) {
      Object.assign(this, structuredClone(data));
      this.parent = parent; this.id = id("e"); this.uuid = `${parent.uuid}.ActiveEffect.${this.id}`; this.flags ??= {};
      Object.assign(this, flagsOf(this));
      docs.set(this.uuid, this);
    }
    get isOwner() { return this.parent.isOwner; }
    async delete() { this.parent.effects = this.parent.effects.filter(e => e !== this); docs.delete(this.uuid); env.deleted.push(this.uuid); }
  }

  let saveTotal = 5;
  class Actor {
    /** owner: id of the player who owns it (the GM owns everything). */
    constructor(aid, type, name, { owner = null } = {}) {
      Object.assign(this, { id: aid, type, name, uuid: `Actor.${aid}`, effects: [], items: [], statuses: new Set(), flags: {}, owner, documentName: "Actor" });
      this.system = { abilities: { str: { mod: 3 }, dex: { mod: 1 } }, attributes: { prof: 2 } };
      Object.assign(this, flagsOf(this));
      docs.set(this.uuid, this);
    }
    get isOwner() { return !!game.user?.isGM || game.user?.id === this.owner; }
    testUserPermission(user) { return !!user?.isGM || user?.id === this.owner; }
    async toggleStatusEffect(sid, { active }) { if (active) this.statuses.add(sid); else this.statuses.delete(sid); }
    async rollSavingThrow(config) { this.lastSave = config; return [{ total: saveTotal }]; }
    async createEmbeddedDocuments(t, list) { const made = list.map(d => new Effect(this, d)); this.effects.push(...made); return made; }
    async delete() { docs.delete(this.uuid); env.deleted.push(this.uuid); }
  }

  class Message {
    constructor(data) {
      Object.assign(this, data);
      this.flags ??= {}; this.whisper ??= []; this.timestamp ??= n++;
      this.uuid = `ChatMessage.${this.id}`;
      this._source = { system: { activity: { uuid: data.activityUuid ?? "Act.1" }, origin: "u0", targets: data.system?.targets ?? [] } };
      Object.assign(this, flagsOf(this));
      docs.set(this.uuid, this);
    }
    async delete() { const i = messages.indexOf(this); if (i >= 0) messages.splice(i, 1); env.deleted.push(this.uuid); }
    async update(changes) { for (const [k, v] of Object.entries(changes)) setPath(this, k, v); return this; }
    getAssociatedItem() { return this.item; }
    getAssociatedActor() { return this.actor; }
    getOriginatingMessage() { return this.origin ?? this; }
    getAssociatedRolls(type) { return this.rolls_?.filter(m => m.type === type) ?? []; }
  }

  const attacker = new Actor("pc1", "character", "Test Fighter", { owner: "p1" });
  const goblin = new Actor("npc1", "npc", "Goblin");
  const ogre = new Actor("npc2", "npc", "Ogre");
  const combat = {
    id: "c1", started: true, round: 1, turn: 0, flags: {},
    combatants: [{ id: "cbPC", actor: attacker, actorId: attacker.id }, { id: "cbG", actor: goblin, actorId: goblin.id }, { id: "cbO", actor: ogre, actorId: ogre.id }]
  };
  Object.assign(combat, flagsOf(combat));
  Object.defineProperty(combat, "combatant", { get() { return this.combatants[this.turn]; } });

  game.combats = { contents: [combat], get: cid => (cid === combat.id ? combat : undefined) };
  game.messages = { get: mid => messages.find(m => m.id === mid), get contents() { return messages; } };
  globalThis.fromUuid = async u => docs.get(u) ?? null;
  globalThis.fromUuidSync = u => docs.get(u) ?? null;
  globalThis.ChatMessage = {
    implementation: { create: async data => { const m = new Message({ id: id("g"), author: game.user, ...data }); messages.push(m); return m; } },
    getWhisperRecipients: () => game.users.filter(u => u.isGM)
  };
  globalThis.CONFIG.Dice = { DamageRoll: class { constructor(f, d, opt) { this.formula = f; this.options = opt; } async evaluate() { this.total = Number(this.formula); return this; } } };
  globalThis.CONFIG.DND5E = { damageTypes: { slashing: { label: "Slashing" } }, weaponMasteries: {} };

  const weapon = (mastery, extra = {}) => ({ type: "weapon", name: "Test Weapon", uuid: "Item.w1", parent: attacker, system: { mastery, damage: { base: { types: new Set(["slashing"]) } } }, ...extra });
  const target = (actor, ac = 12) => ({ actor: actor.uuid, token: null, ac, name: actor.name });

  /** An attack card by the attacker (author p1) against one target. */
  function attackMsg(mastery, total, tgt = goblin, extra = {}) {
    const m = new Message({ id: id("m"), type: "attack", author: game.users.get("p1"), item: weapon(mastery), actor: attacker, system: { mastery, targets: [target(tgt)] }, rolls: [{ total }], ...extra });
    messages.push(m);
    return m;
  }
  /** A damage card that belongs to an attack (through a usage card, as dnd5e links them). */
  function damageMsg(attack) {
    const usage = new Message({ id: id("u"), type: "usage" });
    usage.rolls_ = [attack];
    const d = new Message({ id: id("d"), type: "damage", origin: usage, system: {} });
    messages.push(d);
    return d;
  }
  const fx = (actor, mastery) => actor.effects.find(e => e.flags[MOD]?.mastery === mastery);
  const mods = { wm5e: game.modules.get("wm5e"), ac5e: game.modules.get("automated-conditions-5e"), hub: game.modules.get("table-rules") };

  return Object.assign(env, {
    attacker, goblin, ogre, combat, messages, docs, settings, mods,
    logs: env.logged, Actor, Message, Effect, weapon, target, attackMsg, damageMsg, fx,
    setSave: v => { saveTotal = v; },
    at: level => env.logged.filter(e => e.level === level),
    /** Unclear notes whose key starts with prefix (the kit logs them as warn, category "unclear-auto"). */
    unclear: prefix => env.logged.filter(e => e.category === "unclear-auto" && String(e.key).startsWith(prefix))
  }, o.t ? fastTime(o.t) : {});
}

/**
 * Fake time for one test: setTimeout runs on node:test's mock clock, which moves 100 ms on each turn of the
 * (real) event loop. The engine's 400 ms claim wait then takes a few turns instead of 400 ms of real time.
 * The 60 s player prompt would need 600 turns, so a prompt a test answers never times out by accident.
 */
export function fastTime(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let on = true;
  const step = () => {
    if (!on) return;
    try { t.mock.timers.tick(100); } catch { on = false; return; }
    setImmediate(step);
  };
  setImmediate(step);
  t.after(() => { on = false; });
  return {};
}

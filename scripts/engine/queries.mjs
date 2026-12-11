// Running on the active GM: GM requests (UsedtpLogger.gm, sender checked) and the Cleave/Nick extra-attack query.
import { log } from "../diag.mjs";
import { MOD, flag } from "../shared.mjs";
import { QUERY_EXTRA } from "./core.mjs";
import { PROMPT_MS } from "./prompt.mjs";
import { nickCards, addNickLine } from "./masteries/nick.mjs";
import { onDamageLanded } from "./hooks.mjs";

const GM_TIMEOUT = 15000;

const own = (doc, user) => !!user?.isGM || !!doc?.testUserPermission?.(user, "OWNER");

const onlyKeys = (data, keys) => !!data && typeof data === "object" && !Array.isArray(data) && Object.keys(data).every(k => keys.includes(k));

const isId = v => typeof v === "string" && v.length > 0 && v.length <= 200;

/**
 * Requests the active GM answers. validate gets (data, sender) and must return true; the sender is the User the
 * GM request came from, never a field in the data. A request never carries ids the GM later deletes or moves.
 */
const GM_REQUESTS = {
  /** Damage landed on a creature the sender owns (dnd5e.applyDamage runs on the browser that applied it). */
  damage: {
    async validate(d, sender) {
      if (!onlyKeys(d, ["messageId", "targetUuid"]) || !isId(d.messageId) || !isId(d.targetUuid)) return false;
      if (game.messages.get(d.messageId)?.type !== "damage") return false;
      return own(await fromUuid(d.targetUuid), sender);
    },
    handler: d => onDamageLanded({ messageId: d.messageId, targetUuid: d.targetUuid })
  },
  /** The sender's Sap or Vex was used by an attack roll, on an actor the sender owns. */
  consume: {
    async validate(d, sender) {
      if (!onlyKeys(d, ["effectUuid"]) || !isId(d.effectUuid)) return false;
      const effect = await fromUuid(d.effectUuid);
      return ["sap", "vex"].includes(flag(effect, "mastery")) && own(effect?.parent, sender);
    },
    handler: async d => { await (await fromUuid(d.effectUuid))?.delete(); return true; }
  },
  /** The sender made the Nick attack from this attack card. The GM finds the Nick cards itself. */
  nickLine: {
    validate(d, sender) {
      if (!onlyKeys(d, ["messageId"]) || !isId(d.messageId)) return false;
      const message = game.messages.get(d.messageId);
      return message?.type === "attack" && own(message.getAssociatedActor?.(), sender) && nickCards(message, sender).length > 0;
    },
    handler: (d, sender) => addNickLine(game.messages.get(d.messageId), sender)
  }
};

/** Register the GM requests (init). Needs usedtp Logger 1.8.0+. */
export function registerGMRequests() {
  const gm = globalThis.UsedtpLogger?.gm;
  if (!gm?.register) { log().warn("usedtp Logger 1.8.0 or later is needed: weapon masteries from players' browsers are off"); return false; }
  for (const [name, spec] of Object.entries(GM_REQUESTS)) gm.register(MOD, name, spec);
  return true;
}

/** Ask the active GM to run a request. The answer value, or null when it was refused or could not run. */
export async function askGM(name, data) {
  const gm = globalThis.UsedtpLogger?.gm;
  if (!gm?.request) { log().warn("usedtp Logger 1.8.0 or later is needed: weapon mastery skipped", { request: name }); return null; }
  const r = await gm.request(MOD, name, data, { timeout: GM_TIMEOUT });
  if (r?.ok) return r.value;
  if (r?.reason === "no-gm") log().warn("no GM online: weapon mastery skipped", { request: name, ...data });
  else log().warn(`GM request ${name} not run: ${r?.reason}`, { request: name, ...data });
  return null;
}

/**
 * Make an extra attack in this browser: its own use card (so its Damage button is its own), then the attack roll.
 * Cleave targets the chosen creature; Nick uses the player's current targets. Runs on the attacker's browser.
 */
export async function performExtraAttack({ activityUuid, tokenUuid, extra, fromId, attackMode }) {
  const activity = await fromUuid(activityUuid);
  if (!activity) throw new Error("extra attack: activity not found");
  if (tokenUuid) {
    const tok = await fromUuid(tokenUuid);
    if (!tok?.object) throw new Error("extra attack: target token is not on this browser's canvas");
    for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false });
    tok.object.setTarget(true, { releaseOthers: true });
  }
  const flags = { [MOD]: { extra, fromId } };
  const used = await activity.use({ subsequentActions: false, consume: false }, { configure: false }, { data: { flags } });
  const usageId = used?.message?.id ?? null;
  const config = attackMode ? { attackMode } : {};
  await activity.rollAttack(config, { configure: false }, { data: { flags, system: { origin: usageId } } });
  const card = game.messages.contents.findLast(m => m.type === "attack" && flag(m, "extra") === extra && flag(m, "fromId") === fromId);
  return { usageId, attackId: card?.id ?? null };
}

/**
 * CONFIG.queries[QUERY_EXTRA]: the GM asks this browser to make a Cleave attack for a weapon this user owns.
 * Runs only when the sender is a GM and the data names this user's own attack activity.
 */
export async function onExtraAttackQuery(data, { user } = {}) {
  if (!user?.isGM) { log().warn("extra attack refused: not asked by a GM", { sender: user?.id ?? null }); return null; }
  if (!onlyKeys(data, ["activityUuid", "tokenUuid", "extra", "fromId", "attackMode"]) || !isId(data.activityUuid) || !isId(data.fromId)
    || !["cleave", "nick"].includes(data.extra) || (data.tokenUuid != null && !isId(data.tokenUuid))) {
    log().warn("extra attack refused: bad request", { extra: data?.extra });
    return null;
  }
  const activity = await fromUuid(data.activityUuid);
  if (activity?.type !== "attack" || !activity.item?.isOwner) { log().warn("extra attack refused: not this user's weapon", { activityUuid: data.activityUuid }); return null; }
  return performExtraAttack(data);
}

export async function extraAttackAs(user, data) {
  if (!user || user.id === game.user.id) return performExtraAttack(data);
  return user.query(QUERY_EXTRA, data, { timeout: PROMPT_MS });
}

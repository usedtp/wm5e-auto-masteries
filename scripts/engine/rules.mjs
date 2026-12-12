/*
 * Mastery rules from the 2024 Player's Handbook, as pure functions. No Foundry globals here, so they are tested
 * directly. The engine modules feed them data from Foundry and acts on the result.
 */

/** When each mastery is decided: on the attack roll, or when damage lands. */
export const TIMING = Object.freeze({
  sap: { on: "attack", needs: "hit" },
  topple: { on: "attack", needs: "hit" },
  push: { on: "attack", needs: "hit" },
  graze: { on: "attack", needs: "miss" },
  vex: { on: "damage" },
  slow: { on: "damage" },
  cleave: { on: "attack", needs: "hit" },
  nick: { on: "attack", needs: "any" }
});

/** Masteries built so far. Others are left alone until their phase ships. */
export const BUILT = new Set(["sap", "vex", "slow", "topple", "graze", "push", "cleave", "nick"]);

/** One round is 6 seconds (2024 PHB). Outside combat, a turn is taken to last one round of the game clock. */
export const ROUND_SECONDS = 6;

/**
 * Turn key for once-per-turn limits. Outside combat (no combatId) the turn is the 6-second slice of the game clock,
 * so Cleave and Nick stay once per turn until the clock moves on or combat starts.
 */
export const turnKey = stamp => {
  if (!stamp) return null;
  if (!stamp.combatId) return `out.${Math.floor((Number(stamp.at) || 0) / ROUND_SECONDS)}`;
  return `${stamp.combatId}.${stamp.round}.${stamp.turn}`;
};

/**
 * Hit or miss against one target. 2024 PHB: a natural 20 always hits, a natural 1 always misses.
 * @param {{total:number, isCritical?:boolean, isFumble?:boolean}} roll
 * @param {number|undefined} ac
 * @returns {{hit:boolean, miss:boolean, crit:boolean}|null}  null when the AC is unknown.
 */
export function attackOutcome(roll, ac) {
  if (!roll) return null;
  if (roll.isCritical) return { hit: true, miss: false, crit: true };
  if (roll.isFumble) return { hit: false, miss: true, crit: false };
  if (!Number.isFinite(ac)) return null;
  const hit = roll.total >= ac;
  return { hit, miss: !hit, crit: false };
}

/**
 * Which mastery applies to this attack, or null.
 * Player characters: the mastery dnd5e recorded on the attack (it only records one the character knows).
 * NPCs: house rule only.
 */
export function eligibleMastery({ actorType, messageMastery, itemMastery, homebrew, npcMode, npcHasFeature }) {
  if (actorType === "character") return messageMastery || null;
  if (actorType !== "npc" || !homebrew) return null;
  if (npcMode === "all") return itemMastery || null;
  if (npcMode === "feature" && npcHasFeature) return itemMastery || null;
  return null;
}

/**
 * Turn position of an application: which combat, round, turn and combatant it happened in.
 * Outside a started combat: combatId and combatantId are null, actorUuid names the attacker and at is the game time.
 * @typedef {{combatId:string|null, round:number, turn:number, combatantId:string|null, actorUuid?:string, at?:number}} TurnStamp
 */

/**
 * Is an effect source due to expire at this turn event?
 * "start": at the start of the attacker's next turn. "end": at the end of the attacker's next turn.
 * The turn it was applied in never counts as "next".
 * @param {{edge:"start"|"end", applied:TurnStamp}} source
 * @param {{kind:"start"|"end", combatId:string, round:number, turn:number, combatantId:string}} event
 */
export function sourceExpires(source, event) {
  if (!source?.applied || source.edge !== event.kind) return false;
  const a = source.applied;
  // Applied outside combat (an ambush): the attacker's next turn is their first turn in a combat.
  if (!a.combatId) return !!a.actorUuid && a.actorUuid === event.actorUuid;
  if (a.combatId !== event.combatId || a.combatantId !== event.combatantId) return false;
  return !(a.round === event.round && a.turn === event.turn);
}

/**
 * Applied outside combat and no combat turn came: it has expired once the game clock moved one round (6 seconds)
 * past the attack, because the attacker's next turn would have started and ended by then.
 */
export function outsideExpired(applied, worldTime) {
  if (!applied || applied.combatId) return false;
  return (Number(worldTime) || 0) - (Number(applied.at) || 0) >= ROUND_SECONDS;
}

/** Topple save DC: 8 + the ability modifier used for the attack + Proficiency Bonus. */
export const toppleDC = (abilityMod, prof) => 8 + (Number(abilityMod) || 0) + (Number(prof) || 0);

/** Graze damage: the attack's ability modifier, nothing when it is 0 or less. */
export const grazeDamage = abilityMod => Math.max(0, Number(abilityMod) || 0);

/** Line text for the attack card. Kept short; the GM approves or rejects it. */
export function lineText(mastery, data = {}) {
  const who = data.target ? `${data.target}` : "Target";
  switch (mastery) {
    case "sap": return `Sap: ${who} has Disadvantage on its next attack roll before the start of your next turn.`;
    case "vex": return `Vex: Advantage on your next attack roll against ${who} before the end of your next turn.`;
    case "slow": return `Slow: ${who}'s Speed drops 10 ft until the start of your next turn.`;
    case "topple":
      if (data.already) return `Topple: ${who} is already Prone.`;
      if (data.total === undefined) return `Topple: ${who} must make a DC ${data.dc} Constitution save. GM rolls it.`;
      return data.failed
        ? `Topple: ${who} failed the DC ${data.dc} Constitution save (${data.total}) and is Prone.`
        : `Topple: ${who} made the DC ${data.dc} Constitution save (${data.total}).`;
    case "push":
      if (data.tooLarge) return `Push: ${who} is too large to push (${data.size}).`;
      if (data.noRoom) return `Push: no room to push ${who}.`;
      if (data.notUsed) return `Push: not used.`;
      if (data.noScene) return `Push: the GM must be viewing this scene to push ${who}.`;
      return `Push: ${who} pushed ${data.feet} ft ${data.how ?? "straight away"}.`;
    case "cleave":
      if (data.used) return "Cleave: already used this turn.";
      return `Cleave: second attack against ${data.second}.`;
    case "nick": return `Nick: Light attack with ${data.weapon} as part of the Attack action. Bonus Action still free.`;
    case "graze": return `Graze: ${data.damage} ${data.type ?? ""} damage to ${who} on the miss. Apply it from the Graze card.`.replace("  ", " ");
    default: return `${mastery}: applied.`;
  }
}

/* ---------- Mastery hint (advice before an attack; changes nothing) ---------- */

/** Push moves a creature that is Large or smaller (dnd5e size keys). */
const PUSHABLE = new Set(["tiny", "sm", "med", "lg"]);

const NAMES = { sap: "Sap", vex: "Vex", slow: "Slow", topple: "Topple", push: "Push", graze: "Graze", cleave: "Cleave", nick: "Nick" };

/**
 * How well one mastery fits this target right now, by the 2024 PHB mastery text.
 * @param {string} mastery
 * @param {{prone?:boolean, size?:string, sapped?:boolean, slowed?:boolean, melee?:boolean, cleaveTarget?:boolean,
 *          cleaveUsed?:boolean, nickWeapon?:boolean, nickUsed?:boolean}} s
 * @returns {{fit:"good"|"ok"|"no", why:string}}
 */
export function masteryFit(mastery, s = {}) {
  const r = (fit, why) => ({ fit, why });
  switch (mastery) {
    case "sap": return s.sapped ? r("no", "it already has Sap") : r("good", "Disadvantage on its next attack roll");
    case "topple": return s.prone ? r("no", "it is already Prone") : r("good", "Constitution save or it falls Prone");
    case "slow": return s.slowed ? r("no", "Slow does not stack") : r("ok", "its Speed drops 10 ft");
    case "vex": return r("ok", "Advantage on your next attack against it once you deal damage");
    case "push": return s.size && !PUSHABLE.has(s.size) ? r("no", "too large to push") : r("ok", "push it 10 ft away");
    case "graze": return r("ok", "damage even if you miss");
    case "cleave":
      if (s.melee === false) return r("no", "Cleave needs a melee attack");
      if (s.cleaveUsed) return r("no", "Cleave already used this turn");
      return s.cleaveTarget ? r("good", "another enemy next to it is in reach, so you get a second attack") : r("no", "no second enemy in reach");
    case "nick":
      if (s.nickUsed) return r("no", "Nick already used this turn");
      return s.nickWeapon ? r("good", "an extra attack with your other Light weapon") : r("no", "no second Light weapon");
    default: return r("no", "");
  }
}

/**
 * The hint text for one target: up to 3 masteries that fit, best first. Null when nothing fits.
 * @param {{weapon:string, mastery:string}[]} options  one per weapon (per-weapon facts such as cleaveTarget ride along)
 * @param {object} s  the target's state (see masteryFit) plus target (its name) and vexReady
 */
export function masteryHint(options, s = {}) {
  const rank = { good: 0, ok: 1 };
  const fits = options.map(o => ({ ...o, ...masteryFit(o.mastery, { ...s, ...o }) })).filter(o => o.fit !== "no");
  fits.sort((a, b) => rank[a.fit] - rank[b.fit]);
  const parts = fits.slice(0, 3).map(o => `${NAMES[o.mastery] ?? o.mastery} (${o.weapon}): ${o.why}.`);
  if (s.vexReady) parts.unshift(`Vex: you have Advantage on this attack.`);
  if (!parts.length) return null;
  return [`Weapon mastery against ${s.target ?? "this target"}:`, ...parts].join(" ");
}

import { rejectLine, runLineAction, nickAvailable, nickAttack, conditionsModuleActive, forcePhbRules, knownMastery } from "./engine/engine.mjs";
import { reportContext } from "./report.mjs";
import { fixtureData, saveFixture } from "./fixtures.mjs";
import { tacticalMasteries } from "./engine/hint.mjs";

/*
 * Live self-test for the PHB mastery engine, run by usedtp Logger once per new version (see its README).
 * A test fighter and a test goblin fight in a hidden sandbox; every roll goes through dnd5e's own attack, damage
 * and Apply Damage flow. Dice are fixed (every d20 lands on 11), so results never vary.
 */

const MOD = "wm5e-auto-masteries";
const PACK = "dnd5e.equipment24";

const effect = (actor, mastery) => actor.effects.find(e => e.flags?.[MOD]?.mastery === mastery);
const attackActivity = (actor, name) => actor.items.getName(name)?.system.activities.find(a => a.type === "attack");
const latest = (type, item) => game.messages.contents.findLast(m => m.type === type && m.getAssociatedItem?.()?.id === item.id);

export async function masterySuite(t) {
  if (game.modules.get("wm5e")?.active) return t.skip("Automated Masteries 5e is active, so the PHB engine is idle");
  // It sets Advantage and Disadvantage itself (both at once in the sandbox), so Sap and Vex results cannot be checked.
  if (conditionsModuleActive()) return t.skip("Automated Conditions 5e is active and overrides Advantage and Disadvantage; turn it off to test");
  // The suite checks the 2024 PHB rules. House rules on in the world (Push direction, full 10 ft) would change them.
  forcePhbRules(true);
  try {
    await phbSuite(t);
  } finally {
    forcePhbRules(false);
  }
}

async function phbSuite(t) {
  await t.scene();
  const fighter = await t.actor({
    name: "Test Fighter", type: "character",
    prototypeToken: { actorLink: true, disposition: 1 },
    system: {
      abilities: { str: { value: 16 }, dex: { value: 10 }, con: { value: 14 } },
      traits: { weaponProf: { mastery: { value: ["mace", "shortsword", "club", "quarterstaff", "greatsword", "warhammer", "greataxe", "dagger"] } } }
    }
  });
  const goblin = await t.actor({
    name: "Test Goblin", type: "npc",
    prototypeToken: { actorLink: true, disposition: -1 },
    system: { attributes: { ac: { calc: "flat", flat: 5 }, hp: { value: 200, max: 200 }, movement: { speeds: { walk: 30 } } } }
  });
  await t.items(fighter, PACK, ["Mace", "Shortsword", "Club", "Quarterstaff", "Greatsword", "Warhammer", "Greataxe", "Dagger"]);
  await t.items(goblin, PACK, ["Club"]);
  const fighterTok = await t.token(fighter, { x: 200, y: 200 });
  const goblinTok = await t.token(goblin, { x: 300, y: 200 });
  const combat = await t.combat([fighterTok, goblinTok]);
  t.fixDice(0.53);

  /** Use the weapon and roll its attack, as a player clicking the card would. Returns the attack card. */
  async function attack(actor, weapon, targetTok) {
    t.target(targetTok);
    const activity = attackActivity(actor, weapon);
    t.ok(activity, `${weapon} has an attack activity`);
    const used = await activity.use({ subsequentActions: false, consume: false }, { configure: false }, {});
    await activity.rollAttack({}, { configure: false }, { data: { system: { origin: used?.message?.id } } });
    return t.waitFor(() => latest("attack", activity.item), { message: `${weapon} attack card` });
  }

  /** Roll damage from the same use and apply it to the target with dnd5e's Apply Damage. Returns the damage card. */
  async function damage(attackCard, targetActor) {
    const activity = attackCard.getAssociatedActivity?.() ?? attackActivity(attackCard.getAssociatedActor(), attackCard.getAssociatedItem().name);
    const originId = attackCard._source?.system?.origin ?? attackCard.getOriginatingMessage?.()?.id;
    await activity.rollDamage({}, { configure: false }, { data: { system: { origin: originId } } });
    const card = await t.waitFor(() => latest("damage", activity.item), { message: "damage card" });
    const damages = card.rolls.map(r => ({ value: r.total, type: r.options.type, properties: new Set(r.options.properties ?? []) }));
    await targetActor.applyDamage(damages, { isDelta: true, origin: card });
    return card;
  }

  const line = (card, mastery) => card.flags?.[MOD]?.lines?.find(l => l.mastery === mastery);

  /** Put the goblin back on its starting square, so a failed step cannot move it for the next one. */
  const HOME = { x: 300, y: 200 };
  async function goblinHome() {
    if (goblinTok.x !== HOME.x || goblinTok.y !== HOME.y) await goblinTok.update(HOME, { animate: false });
    await t.waitFor(() => goblinTok.x === HOME.x && goblinTok.y === HOME.y, { message: "goblin on its starting square" });
  }

  let sapCard;
  await t.step("Sap: a hit puts Sap on the target and a line on the card", async () => {
    sapCard = await attack(fighter, "Mace", goblinTok);
    t.equal(sapCard.system.mastery, "sap", "dnd5e recorded the Sap mastery");
    await t.waitFor(() => effect(goblin, "sap"), { message: "Sap effect" });
    await t.waitFor(() => line(sapCard, "sap")?.status === "applied", { message: "Sap line" });
  });

  await t.step("Mastery hint: reads the same known mastery dnd5e recorded on the attack", async () => {
    t.equal(knownMastery(fighter, fighter.items.getName("Mace")), sapCard?.system?.mastery ?? "sap", "Mace: the mastery dnd5e put on the card");
    t.equal(knownMastery(goblin, goblin.items.getName("Club")), null, "PHB: the goblin's Club gives no mastery");
  });

  await t.step("Tactical Master: dnd5e keeps bonus masteries where the hint reads them, and offers them on the weapon", async () => {
    await fighter.update({ "system.traits.weaponProf.mastery.bonus": ["slow"] });
    const mace = fighter.items.getName("Mace");
    t.equal(tacticalMasteries(fighter, mace, knownMastery(fighter, mace)).join(), "slow", "the hint reads system.traits.weaponProf.mastery.bonus");
    t.ok(mace.system.masteryOptions?.some?.(o => o.value === "slow"), "dnd5e's attack dialog offers Slow on the Mace");
    await fighter.update({ "system.traits.weaponProf.mastery.bonus": [] });
  });

  await t.step("Fixtures: real actor, weapon, spell, token, attack card and roll saved for the Node tests", async () => {
    t.ok(sapCard, "the Sap attack card exists");
    const spell = (await game.packs.get("dnd5e.spells24")?.getDocuments({ name: "Fire Bolt" }))?.[0] ?? null;
    const path = await saveFixture(fixtureData({
      actor: fighter, weapon: fighter.items.getName("Mace"), spell, token: fighterTok, attackCard: sapCard, roll: sapCard.rolls[0]
    }));
    t.ok(path, `saved Data/${path}`);
  });

  await t.step("Sap: the target's next attack has Disadvantage, then Sap is gone", async () => {
    const card = await attack(goblin, "Club", fighterTok);
    t.ok(card.rolls[0].hasDisadvantage, "goblin attack rolled with Disadvantage");
    await t.waitFor(() => !effect(goblin, "sap"), { message: "Sap used up" });
  });

  let vexCard;
  await t.step("Vex: nothing on the hit alone; applies when damage lands", async () => {
    vexCard = await attack(fighter, "Shortsword", goblinTok);
    t.ok(!effect(fighter, "vex"), "no Vex before damage");
    await damage(vexCard, goblin);
    await t.waitFor(() => effect(fighter, "vex"), { message: "Vex effect after damage" });
  });

  await t.step("Vex: next attack against that creature has Advantage, then Vex is gone", async () => {
    const card = await attack(fighter, "Shortsword", goblinTok);
    t.ok(card.rolls[0].hasAdvantage, "attack rolled with Advantage");
    await t.waitFor(() => !effect(fighter, "vex"), { message: "Vex used up" });
  });

  let slowCard;
  await t.step("Slow: damage lands, every speed drops 10 ft", async () => {
    slowCard = await attack(fighter, "Club", goblinTok);
    await damage(slowCard, goblin);
    await t.waitFor(() => effect(goblin, "slow"), { message: "Slow effect" });
    await t.waitFor(() => line(slowCard, "slow"), { message: "Slow line" });
    t.equal(goblin.system.attributes.movement.speeds.walk, 20, "walk speed");
  });

  await t.step("Reject: the GM's Reject button removes the Slow", async () => {
    const id = line(slowCard, "slow")?.id;
    t.ok(id, "Slow line exists");
    const button = document.querySelector(`[data-message-id="${slowCard.id}"] .wm5eam-reject`);
    if (button) button.click(); else await rejectLine(slowCard, id);
    await t.waitFor(() => !effect(goblin, "slow"), { message: "Slow removed" });
    await t.waitFor(() => line(slowCard, "slow")?.status === "rejected", { message: "line marked rejected" });
    t.equal(goblin.system.attributes.movement.speeds.walk, 30, "walk speed restored");
  });

  await t.step("Turn change: Sap ends at the start of the attacker's next turn; its line counts as approved", async () => {
    const card = await attack(fighter, "Mace", goblinTok);
    await t.waitFor(() => effect(goblin, "sap"), { message: "Sap effect" });
    await combat.nextTurn();
    t.ok(effect(goblin, "sap"), "still on during the goblin's turn");
    await combat.nextTurn();
    await t.waitFor(() => !effect(goblin, "sap"), { message: "Sap expired" });
    await t.waitFor(() => line(card, "sap")?.status === "approved", { message: "line approved" });
  });

  /** Click a GM button on a card line, or call the engine if the card is not drawn in this browser. */
  async function press(card, cls, fallback) {
    const button = document.querySelector(`[data-message-id="${card.id}"] .${cls}`);
    if (button) button.click(); else await fallback();
  }

  await t.step("Topple: hit gives the GM a Roll save button at DC 8 + Str + PB", async () => {
    const card = await attack(fighter, "Quarterstaff", goblinTok);
    const l = await t.waitFor(() => line(card, "topple"), { message: "Topple line" });
    const dc = 8 + fighter.system.abilities.str.mod + fighter.system.attributes.prof;
    t.equal(l.save?.dc, dc, "Topple DC");
    t.ok(l.actions?.some(a => a.id === "rollSave"), "Roll save button");
    await press(card, "wm5eam-action-rollSave", () => runLineAction(card, l.id, "rollSave"));
    await t.waitFor(() => goblin.statuses.has("prone"), { message: "goblin Prone after failed save" });
    await t.waitFor(() => /failed/.test(line(card, "topple")?.text ?? ""), { message: "line shows the failed save" });
    await press(card, "wm5eam-reject", () => rejectLine(card, l.id));
    await t.waitFor(() => !goblin.statuses.has("prone"), { message: "Reject removes Prone" });
  });

  await t.step("Graze: a miss posts a damage card equal to the Str modifier; Reject deletes it", async () => {
    // dnd5e 6 recalculates NPC AC from the whole object; a flat-only update is ignored.
    await goblin.update({ "system.attributes.ac": { calc: "flat", flat: 30 } });
    try {
      await t.waitFor(() => goblin.system.attributes.ac.value === 30, { message: "goblin AC 30" });
      const card = await attack(fighter, "Greatsword", goblinTok);
      const l = await t.waitFor(() => line(card, "graze"), { message: "Graze line" });
      const graze = await t.waitFor(() => game.messages.contents.find(m => m.flags?.[MOD]?.extra === "graze" && m.flags[MOD].attackId === card.id), { message: "Graze damage card" });
      t.equal(graze.rolls[0].total, fighter.system.abilities.str.mod, "Graze damage");
      await press(card, "wm5eam-reject", () => rejectLine(card, l.id));
      await t.waitFor(() => !game.messages.get(graze.id), { message: "Graze card deleted" });
    } finally {
      await goblin.update({ "system.attributes.ac": { calc: "flat", flat: 5 } });
    }
  });

  await t.step("Push: 10 ft straight away when the attacker picks 10 ft; Reject puts it back", async () => {
    await goblinHome();
    const gs = canvas.grid.size;
    const start = { x: goblinTok.x, y: goblinTok.y };
    const card = await attack(fighter, "Warhammer", goblinTok);
    const ten = await t.waitFor(() => document.body.querySelector('.application button[data-action="10"]'), { message: "5 or 10 ft prompt" });
    ten.click();
    await t.waitFor(() => goblinTok.x === start.x + 2 * gs && goblinTok.y === start.y, { message: "goblin 10 ft east" });
    const l = await t.waitFor(() => line(card, "push"), { message: "Push line" });
    t.ok(/10 ft straight away/.test(l.text), "line says 10 ft straight away");
    await press(card, "wm5eam-reject", () => rejectLine(card, l.id));
    await t.waitFor(() => goblinTok.x === start.x && goblinTok.y === start.y, { message: "goblin back after Reject" });
  });

  await t.step("Push: a wall after 5 ft stops it at 5 ft; the player still picks", async () => {
    await goblinHome();
    const gs = canvas.grid.size;
    const start = { x: goblinTok.x, y: goblinTok.y };
    const wallX = start.x + 2 * gs;
    const [wall] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [wallX, start.y - gs, wallX, start.y + 2 * gs] }]);
    try {
      await t.waitFor(() => canvas.walls.placeables.some(w => w.document.id === wall.id), { message: "wall drawn" });
      const card = await attack(fighter, "Warhammer", goblinTok);
      const five = await t.waitFor(() => document.body.querySelector('.application button[data-action="5"]'), { message: "5 ft or no push prompt" });
      t.ok(!document.body.querySelector('.application button[data-action="10"]'), "no 10 ft choice past the wall");
      five.click();
      await t.waitFor(() => goblinTok.x === start.x + gs, { message: "goblin 5 ft east" });
      const l = await t.waitFor(() => line(card, "push"), { message: "Push line" });
      t.ok(/5 ft/.test(l.text), "line says 5 ft");
      await press(card, "wm5eam-reject", () => rejectLine(card, l.id));
      await t.waitFor(() => goblinTok.x === start.x, { message: "goblin back" });
    } finally {
      await wall.delete();
    }
  });

  await t.step("Push: a Huge target is not pushed", async () => {
    await goblinHome();
    const start = { x: goblinTok.x, y: goblinTok.y };
    await goblin.update({ "system.traits.size": "huge" });
    const card = await attack(fighter, "Warhammer", goblinTok);
    const l = await t.waitFor(() => line(card, "push"), { message: "Push line" });
    t.ok(/too large/.test(l.text), "line says too large");
    t.equal(goblinTok.x, start.x, "goblin did not move");
  });
  await goblin.update({ "system.traits.size": "med" });

  await t.step("Cleave: a hit attacks the only hostile creature next to the target without asking; damage drops the Str modifier; once per turn", async () => {
    await goblinHome();
    const gs = canvas.grid.size;
    const second = await t.actor({ name: "Test Goblin B", type: "npc", prototypeToken: { actorLink: true, disposition: -1 }, system: { attributes: { ac: { calc: "flat", flat: 5 }, hp: { value: 50, max: 50 } } } });
    const secondTok = await t.token(second, { x: goblinTok.x, y: goblinTok.y + gs });
    const card = await attack(fighter, "Greataxe", goblinTok);
    const l = await t.waitFor(() => line(card, "cleave"), { message: "Cleave line", timeout: 10000 });
    t.ok(/Test Goblin B/.test(l.text), "second attack against the other goblin");
    const cleave = await t.waitFor(() => game.messages.contents.find(m => m.type === "attack" && m.flags?.[MOD]?.extra === "cleave" && m.flags[MOD].fromId === card.id), { message: "Cleave attack card" });
    t.equal(cleave.system.targets?.[0]?.name, "Test Goblin B", "Cleave card targets the second goblin");
    const usageId = cleave._source?.system?.origin;
    const el = document.body.querySelector(`[data-message-id="${usageId}"]`);
    t.ok(el, "Cleave use card is in the chat log");
    const axe = fighter.items.getName("Greataxe").system.activities.find(a => a.type === "attack");
    await axe.rollDamage({ event: { target: el } }, { configure: false }, { data: { system: { origin: usageId } } });
    const dmg = await t.waitFor(() => game.messages.contents.findLast(m => m.type === "damage" && m._source?.system?.origin === usageId), { message: "Cleave damage card" });
    t.equal(dmg.rolls[0].total, dmg.rolls[0].dice.reduce((a, d) => a + d.total, 0), "Cleave damage is dice only");
    const again = await attack(fighter, "Greataxe", goblinTok);
    await t.waitFor(() => /already used/.test(line(again, "cleave")?.text ?? ""), { message: "second Cleave refused this turn" });
    await press(card, "wm5eam-reject", () => rejectLine(card, l.id));
    await t.waitFor(() => !game.messages.get(cleave.id), { message: "Cleave card deleted on Reject" });
    await secondTok.delete();
  });

  await t.step("Nick: Light attack (Nick) rolls the other Light weapon off-hand, once per turn; Reject removes it", async () => {
    await fighter.items.getName("Dagger").update({ "system.equipped": true });
    await fighter.items.getName("Shortsword").update({ "system.equipped": true });
    const card = await attack(fighter, "Dagger", goblinTok);
    t.ok(nickAvailable(card), "Nick button available on the attacker's turn");
    await press(card, "wm5eam-nick", () => nickAttack(card));
    const extra = await t.waitFor(() => game.messages.contents.find(m => m.type === "attack" && m.flags?.[MOD]?.extra === "nick" && m.flags[MOD].fromId === card.id), { message: "Nick attack card" });
    t.equal(extra.getAssociatedItem()?.name, "Shortsword", "Light attack with the shortsword");
    t.equal(extra.system.mode, "offhand", "off-hand mode, so damage drops a positive modifier");
    const l = await t.waitFor(() => line(card, "nick"), { message: "Nick line" });
    t.ok(!nickAvailable(card), "once per turn");
    await press(card, "wm5eam-reject", () => rejectLine(card, l.id));
    await t.waitFor(() => !game.messages.get(extra.id), { message: "Nick card deleted on Reject" });
  });

  await t.step("Report: Error/Unclear context carries the engine and its lines", async () => {
    const ctx = reportContext(slowCard);
    t.ok(ctx.lines.some(l => l.mastery === "slow" && l.status === "rejected"), "rejected Slow line in report");
    t.ok(/PHB/.test(ctx.engine), "engine named");
  });
}

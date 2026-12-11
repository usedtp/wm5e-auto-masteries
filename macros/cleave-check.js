// Cleave diagnostic. Read-only. Run as a Script macro.
// Setup: select the ATTACKER token (click it), and TARGET the creature it hit (T key or right-click > target).
// Lists every other token and whether the module's Cleave can reach it, with the reason when it cannot.
// It uses the module's own rule (api.cleaveCheck), so the macro and Cleave always agree.
// Failures are logged through usedtp Logger under WM5E Auto Masteries.
const MOD = "wm5e-auto-masteries";
const api = game.modules.get(MOD)?.api;
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const lines = [];
const attacker = canvas.tokens.controlled[0];
const first = [...game.user.targets][0];
const setup = !api?.cleaveCheck ? "WM5E Auto Masteries 2.13.0 or later must be active."
  : game.modules.get("wm5e")?.active ? "Automated Masteries 5e is active, so it handles Cleave, not this module."
  : !attacker ? "Select the attacker token first."
  : !first ? "Target the creature the attacker hit first." : null;
if (setup) lines.push(`<b>Cleave check</b> | ${setup}`);
else await api.log().guard("Cleave check", async () => {
  const weapon = attacker.actor?.itemTypes.weapon.find(i => i.system.mastery === "cleave");
  lines.push(`<b>Cleave check</b> | Attacker: ${esc(attacker.name)} | Hit: ${esc(first.name)} | Weapon: ${esc(weapon?.name ?? "no Cleave weapon found")}`);
  const all = api.cleaveCheck(canvas.scene, attacker.document, first.document, weapon);
  for (const c of all) {
    const side = c.hostile ? "hostile, rolled without asking if it is the only one" : "not hostile, the player is asked";
    lines.push(`${c.ok ? "<b>CAN</b>" : "NO"} | ${esc(c.token.name)} | ${c.toAttacker} ft to attacker, ${c.toTarget} ft to first target${c.ok ? ` | ${side}` : ` | ${c.why.join("; ")}`}`);
  }
  lines.push(`<b>Creatures Cleave can reach: ${all.filter(c => c.ok).length}</b>`);
}, { actor: attacker?.name, target: first?.name, mastery: "cleave" });
ChatMessage.implementation.create({ content: lines.join("<br>"), whisper: [game.user.id] });

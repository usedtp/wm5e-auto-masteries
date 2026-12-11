// WM5E mastery audit. READ-ONLY: changes nothing. Run as GM in a Script macro.
// Compares each character's known weapon masteries with what the 2024 PHB allows, and lists every NPC whose
// weapons carry a mastery. Saves a text report and whispers a summary.
// The caps and level-up picks come from the module itself (api.masteryCap, api.levelUpPicks), so the macro and the
// module always agree. Failures are logged through usedtp Logger under WM5E Auto Masteries.
const api = game.modules.get("wm5e-auto-masteries")?.api;
if (!api?.masteryCap || !api?.levelUpPicks) {
  ui.notifications.warn("WM5E mastery audit: WM5E Auto Masteries 2.13.0 or later must be active.");
} else {
  await api.log().guard("mastery audit", async () => {
    const out = [];
    const summary = { pcs: 0, pcsOver: 0, npcs: 0, npcsWithMastery: 0 };
    const wm5e = game.modules.get("wm5e")?.active;
    out.push(`WM5E mastery audit | ${new Date().toISOString()} | world: ${game.world.title}`);
    out.push(`Automated Masteries 5e: ${wm5e ? `active, "Enable NPC Masteries": ${game.settings.get("wm5e", "npcMasteries")}` : "not active"}`);
    out.push("", "== PLAYER CHARACTERS ==", "name | classes | allowed | known | level-up picks | verdict");
    for (const a of game.actors.filter(x => x.type === "character")) {
      summary.pcs++;
      const allowed = api.masteryCap(a);
      const known = [...(a._source.system?.traits?.weaponProf?.mastery?.value ?? [])].sort();
      const over = known.length - allowed;
      if (over > 0) summary.pcsOver++;
      const cls = Object.entries(a.classes ?? {}).map(([id, c]) => `${id} ${c.system.levels ?? 0}`).join(" / ") || "no class";
      out.push(`${a.name} | ${cls} | ${allowed} | ${known.join(", ") || "-"} | ${api.levelUpPicks(a).sort().join(", ") || "-"} | ${over > 0 ? `OVER by ${over}` : "OK"}`);
    }
    out.push("", "== NPCs AND ENEMIES ==", "name | weapons with a mastery | has a Weapon Mastery feature");
    for (const a of game.actors.filter(x => x.type === "npc")) {
      summary.npcs++;
      const ws = (a.itemTypes.weapon ?? []).filter(i => i.system.mastery).map(i => `${i.name} (${i.system.mastery})`);
      if (!ws.length) continue;
      summary.npcsWithMastery++;
      out.push(`${a.name} | ${ws.join(", ")} | ${a.items.some(i => i.type === "feat" && /weapon mastery/i.test(i.name)) ? "yes" : "no"}`);
    }
    foundry.utils.saveDataToFile(out.join("\n"), "text/plain", "wm5e-mastery-audit.txt");
    await ChatMessage.implementation.create({
      whisper: [game.user.id],
      content: `<b>WM5E mastery audit (read-only)</b><br>Player characters: ${summary.pcs}, over the PHB limit: ${summary.pcsOver}<br>`
        + `NPCs: ${summary.npcs}, with weapon masteries: ${summary.npcsWithMastery}<br>Full report saved as wm5e-mastery-audit.txt`
    });
  });
}

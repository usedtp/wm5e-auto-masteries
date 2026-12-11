// Automated Masteries 5e (wm5e): the GM's choice for its per-user "Automatically Trigger Masteries" setting.
import { log } from "./diag.mjs";
import { MOD } from "./shared.mjs";

export const WM5E = "wm5e";

// GM control of Automated Masteries 5e's per-user "Automatically Trigger Masteries" (wm5e.autoMasteries).
// Each client syncs its own user setting to the GM's choice once at login and on change; no writes when already in sync.
export async function applyAutoTrigger() {
  if (!game.modules.get(WM5E)?.active) return;
  const mode = game.settings.get(MOD, "autoTrigger");
  const def = game.settings.settings.get(`${WM5E}.autoMasteries`);
  if (!def) {
    log().unclear("autotrigger-setting-missing",
      `Automated Masteries 5e has no "autoMasteries" setting, so auto-trigger cannot be set to "${mode}". Each player sets it in Automated Masteries 5e.`,
      { weapon: null, mastery: null, actor: null, mode, wm5eVersion: game.modules.get(WM5E)?.version });
    return;
  }
  def.config = mode === "players";
  if (mode === "players") return;
  const want = mode === "on";
  if (game.settings.get(WM5E, "autoMasteries") !== want) {
    await log().guard("set auto-trigger", () => game.settings.set(WM5E, "autoMasteries", want), { weapon: null, mastery: null, actor: null, mode, want });
  }
}

export function registerAutoTriggerSetting() {
  game.settings.register(MOD, "autoTrigger", {
    name: "WM5EAM.autoTrigger.name", hint: "WM5EAM.autoTrigger.hint",
    scope: "world", config: true, type: String, default: "on",
    choices: { on: "WM5EAM.autoTrigger.on", off: "WM5EAM.autoTrigger.off", players: "WM5EAM.autoTrigger.players" },
    onChange: () => applyAutoTrigger()
  });
}

// World settings and the Table Rules registration.
import { MOD } from "../shared.mjs";
import { HUB } from "./core.mjs";

export function registerEngineSettings() {
  // While Table Rules is on, the house rules are edited in its window instead of on this module's settings page.
  const config = !(game.modules?.get(HUB)?.active === true);
  game.settings.register(MOD, "homebrew", {
    name: "WM5EAM.homebrew.name", hint: "WM5EAM.homebrew.hint",
    scope: "world", config, type: Boolean, default: false
  });
  for (const key of ["pushDirection", "pushSlide", "pushFull"]) {
    game.settings.register(MOD, key, {
      name: `WM5EAM.${key}.name`, hint: `WM5EAM.${key}.hint`,
      scope: "world", config, type: Boolean, default: false
    });
  }
  game.settings.register(MOD, "npcMasteries", {
    name: "WM5EAM.npcMasteries.name", hint: "WM5EAM.npcMasteries.hint",
    scope: "world", config, type: String, default: "off",
    choices: { off: "WM5EAM.npcMasteries.off", feature: "WM5EAM.npcMasteries.feature", all: "WM5EAM.npcMasteries.all" }
  });
}

/** List the house rules in Table Rules, when it is on. Values stay in this module's own settings. */
export function registerWithHub() {
  const hub = game.modules?.get(HUB);
  if (!hub?.active) return;
  const t = key => game.i18n.localize(`WM5EAM.${key}`);
  const rule = key => ({ key, label: t(`hub.${key}.label`), hint: t(`hub.${key}.hint`), phb: t(`hub.${key}.phb`) });
  hub.api.register(MOD, {
    title: "WM5E Auto Masteries",
    allowKey: "homebrew",
    rules: [
      rule("pushDirection"),
      rule("pushSlide"),
      rule("pushFull"),
      { ...rule("npcMasteries"), type: "choice", choices: { off: t("npcMasteries.off"), feature: t("npcMasteries.feature"), all: t("npcMasteries.all") } }
    ]
  });
}

// Chat card rendering of the mastery lines and the switch-over warning.
import { log } from "../diag.mjs";
import { flag } from "../shared.mjs";
import { TIMING, BUILT } from "./rules.mjs";
import { AC5E, engineActive, conditionsModuleActive, masteryFor, findAttack } from "./core.mjs";
import { hasLine, setLineStatus, rejectLine, runLineAction } from "./lines.mjs";
import { nickAvailable, nickAttack } from "./masteries/nick.mjs";
import { onDamageLanded } from "./hooks.mjs";

const loc = key => game.i18n.localize(`WM5EAM.lines.${key}`);

/** Actions running in this browser, by message, button and line. A card re-render keeps their buttons disabled. */
const running = new Set();

/** A card button. While its action runs, it is disabled (and stays so across re-renders), so a double click acts once. */
function button(label, cls, onClick, key) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.textContent = label;
  b.disabled = running.has(key);
  b.addEventListener("click", async ev => {
    ev.preventDefault();
    ev.stopPropagation();
    if (running.has(key)) return;
    running.add(key);
    b.disabled = true;
    try { await log().guard(cls, onClick); } finally { running.delete(key); b.disabled = false; }
  });
  return b;
}

/** Mastery lines on attack cards; GM Apply weapon mastery button on damage cards. */
export function renderMasteryUI(message, html) {
  const root = html?.querySelector?.(".message-content") ?? html;
  if (!root) return;

  const lines = flag(message, "lines");
  if (message.type === "attack" && lines?.length && !root.querySelector?.(".wm5eam-lines")) {
    const box = document.createElement("div");
    box.className = "wm5eam-lines";
    for (const line of lines) {
      const row = document.createElement("div");
      row.className = `wm5eam-line wm5eam-${line.status}`;
      const text = document.createElement("span");
      text.className = "wm5eam-line-text";
      text.textContent = line.text;
      row.append(text);
      if (line.status === "applied" && game.user?.isGM) {
        for (const a of line.actions ?? []) row.append(button(a.label, `wm5eam-action-${a.id}`, () => runLineAction(message, line.id, a.id), `${message.id}:${line.id}:${a.id}`));
        row.append(
          button(loc("approve"), "wm5eam-approve", () => setLineStatus(message, line.id, "approved"), `${message.id}:${line.id}:line`),
          button(loc("reject"), "wm5eam-reject", () => rejectLine(message, line.id), `${message.id}:${line.id}:line`)
        );
      } else if (line.status !== "applied") {
        const tag = document.createElement("span");
        tag.className = "wm5eam-line-status";
        tag.textContent = loc(line.status);
        row.append(tag);
      }
      box.append(row);
    }
    root.append(box);
  }

  if (message.type === "attack" && !root.querySelector?.(".wm5eam-nick") && nickAvailable(message)) {
    const row = document.createElement("div");
    row.className = "wm5eam-apply";
    row.append(button(loc("nick"), "wm5eam-nick", () => nickAttack(message), `${message.id}:nick`));
    root.append(row);
  }

  if (message.type === "damage" && game.user?.isGM && engineActive() && !root.querySelector?.(".wm5eam-apply")) {
    const attack = findAttack(message);
    const mastery = attack ? masteryFor(attack) : null;
    if (attack && BUILT.has(mastery) && TIMING[mastery]?.on === "damage" && !hasLine(attack, mastery)) {
      const row = document.createElement("div");
      row.className = "wm5eam-apply";
      row.append(button(loc("applyMastery"), "wm5eam-apply-button", () => onDamageLanded({ messageId: message.id, manual: true }), `${message.id}:apply`));
      const tray = root.querySelector?.("damage-application");
      if (tray?.after) tray.after(row); else root.append(row);
    }
  }
}

let warned = false;

let warnedConditions = false;

/** GM notice while Automated Masteries 5e or Automated Conditions 5e is active. */
export function warnIfOtherEngine() {
  if (!game.user?.isGM) return;
  if (!warned && !engineActive()) {
    warned = true;
    ui.notifications?.warn(game.i18n?.localize("WM5EAM.engine.otherActive") ?? "WM5EAM.engine.otherActive", { permanent: true });
    log().info("mastery engine idle: Automated Masteries 5e is active");
  }
  if (!warnedConditions && engineActive() && conditionsModuleActive()) {
    warnedConditions = true;
    ui.notifications?.warn(game.i18n?.localize("WM5EAM.engine.conditionsActive") ?? "WM5EAM.engine.conditionsActive", { permanent: true });
    log().warn("Automated Conditions 5e is active: it sets Advantage and Disadvantage on attacks and can cancel Sap and Vex", { version: game.modules.get(AC5E)?.version ?? null });
  }
}

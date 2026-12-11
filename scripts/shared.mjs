/* Names and helpers every file of this module shares. Import from here; do not redefine them. */
export const MOD = "wm5e-auto-masteries";

const HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#x27;" };
/** Escape text before it goes into HTML: chat card content, dialog content, button labels and titles. Same output as foundry.utils.escapeHTML. */
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => HTML[c]);
export const setting = (key, fallback) => { try { return game.settings.get(MOD, key); } catch (err) { return fallback; } };
export const flag = (doc, key) => doc?.flags?.[MOD]?.[key];

// Asking a player a question in their own browser, with a timeout.
import { log } from "../diag.mjs";

export const PROMPT_MS = 60000;

/** The user who should answer the attacker's choices: the player who rolled, else this GM. */
export function askerFor(attackMessage) {
  const author = attackMessage.author;
  return author?.active && !author.isGM ? author : game.user;
}

/** Ask a user a button question. Null on timeout, close or error. */
export async function ask(user, { title, content, buttons }) {
  const { DialogV2 } = foundry.applications.api;
  const config = { window: { title }, content, buttons, rejectClose: false };
  try {
    const answer = DialogV2.query ? DialogV2.query(user, "wait", config) : DialogV2.wait(config);
    return await Promise.race([answer, new Promise(r => setTimeout(() => r(null), PROMPT_MS))]);
  } catch (err) {
    log().warn("push prompt failed", { user: user?.name, error: err?.message });
    return null;
  }
}

// Push: moves the target token (the path geometry is in ../push.mjs, which is pure).
import { log } from "../../diag.mjs";
import { esc } from "../../shared.mjs";
import { lineText } from "../rules.mjs";
import { PUSHABLE, COMPASS, direction, planPath, choosePath, distances, savedPosition, centerOf } from "../push.mjs";
import { house } from "../core.mjs";
import { addLine } from "../lines.mjs";
import { askerFor, ask } from "../prompt.mjs";

/** Center of the token position nearest a point (square grids snap; gridless keeps the point). */
function snapCenterFor(tok, point) {
  const gs = canvas.grid.size;
  const w = tok.width * gs, h = tok.height * gs;
  if (!canvas.grid.type) return point;
  const x = Math.round((point.x - w / 2) / gs) * gs, y = Math.round((point.y - h / 2) / gs) * gs;
  return { x: x + w / 2, y: y + h / 2 };
}

/** Open square: inside the scene, no wall on the way, no other token there. */
function openFor(tok) {
  const gs = canvas.grid.size;
  const w = tok.width * gs, h = tok.height * gs;
  const rect = canvas.dimensions?.sceneRect;
  return (from, to) => {
    const x = to.x - w / 2, y = to.y - h / 2;
    if (rect && (x < rect.x || y < rect.y || x + w > rect.x + rect.width || y + h > rect.y + rect.height)) return false;
    if (CONFIG.Canvas.polygonBackends.move.testCollision(from, to, { type: "move", mode: "any" })) return false;
    for (const other of canvas.scene.tokens) {
      if (other.id === tok.id) continue;
      const o = savedPosition(other);
      const ox = o.x, oy = o.y, ow = o.width * gs, oh = o.height * gs;
      if (x < ox + ow - 1 && x + w > ox + 1 && y < oy + oh - 1 && y + h > oy + 1) return false;
    }
    return true;
  };
}

/** Push: straight away from the attacker, 5 or 10 ft, stopping at the last open square. */
export async function applyPush({ id, attackMessage, attacker, target, targetActor, stamp }) {
  const name = target?.name ?? targetActor.name;
  const line = data => addLine(attackMessage, { id, mastery: "push", status: data.status ?? "applied", applied: stamp, text: lineText("push", { target: name, ...data }), undo: data.undo });
  const size = targetActor.system?.traits?.size;
  if (size && !PUSHABLE.has(size)) return line({ tooLarge: true, size: CONFIG.DND5E?.actorSizes?.[size]?.label ?? size, status: "approved" });

  const targetTok = target?.token ? await fromUuid(target.token) : null;
  const scene = targetTok?.parent;
  const attackerTok = scene?.tokens?.get(attackMessage.speaker?.token) ?? scene?.tokens?.find(t => t.actor?.uuid === attacker.uuid);
  if (!targetTok || !attackerTok) { log().warn("push needs both tokens on one scene", { messageId: attackMessage.id }); return null; }
  if (canvas.scene?.id !== scene.id) return line({ noScene: true, status: "approved" });

  const gs = canvas.grid.size;
  const asker = askerFor(attackMessage);
  let dir = direction(centerOf(attackerTok, gs), centerOf(targetTok, gs));
  let how = "straight away";
  if (house("pushDirection")) {
    const pick = await ask(asker, {
      title: game.i18n.format("WM5EAM.push.directionTitle", { target: esc(name) }),
      content: `<p>${game.i18n.localize("WM5EAM.push.directionHint")}</p>`,
      buttons: [{ action: "away", label: game.i18n.localize("WM5EAM.push.away"), default: true }, ...Object.keys(COMPASS).map(k => ({ action: k, label: k }))]
    });
    if (pick && COMPASS[pick]) { dir = COMPASS[pick]; how = `to the ${pick}`; }
  }
  if (!dir) return line({ noRoom: true, status: "approved" });

  const center = centerOf(targetTok, gs);
  const plan = d => planPath({ center, dir: d, size: gs, snapCenter: p => snapCenterFor(targetTok, p), isOpen: openFor(targetTok) });
  const { path, slid } = choosePath({ dir, slide: house("pushSlide"), plan });
  if (!path.length) return line({ noRoom: true, status: "approved" });
  if (slid) how += ", sliding 45 degrees";

  const feet = distances(path, canvas.grid.distance);
  let pick = feet.at(-1);
  if (!house("pushFull")) { // PHB "you can push": ask even when only 5 ft is open
    const answer = await ask(asker, {
      title: game.i18n.format("WM5EAM.push.distanceTitle", { target: esc(name) }),
      content: `<p>${game.i18n.localize("WM5EAM.push.distanceHint")}</p>`,
      buttons: [...feet.slice().reverse().map((f, i) => ({ action: String(f), label: `${f} ft`, default: i === 0 })), { action: "0", label: game.i18n.localize("WM5EAM.push.none") }]
    });
    if (answer !== null && answer !== undefined) pick = Number(answer);
  }
  if (!pick) return line({ notUsed: true, status: "approved" });

  const dest = path[feet.indexOf(pick)];
  const saved = savedPosition(targetTok);
  const before = { x: saved.x, y: saved.y };
  await targetTok.update({ x: dest.x - (targetTok.width * gs) / 2, y: dest.y - (targetTok.height * gs) / 2 }, { animate: true });
  await line({ feet: pick, how, undo: { type: "move", tokenUuid: targetTok.uuid, x: before.x, y: before.y } });
  log().info("push applied", { messageId: attackMessage.id, feet: pick, slid });
  return null;
}

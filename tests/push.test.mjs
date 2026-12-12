// Push planning (2024 PHB): straight line from attacker center through target center, 5 ft squares, stop when blocked.
// Pure functions in scripts/engine/push.mjs; no Foundry objects.
import test from "node:test";
import assert from "node:assert/strict";
import { direction, rotate, planPath, choosePath, distances, PUSHABLE, COMPASS, savedPosition, centerOf } from "../scripts/engine/push.mjs";

const near = (a, b) => Math.abs(a - b) < 1e-9;
const GS = 100; // grid square in pixels, 5 ft
const snap = p => ({ x: Math.round((p.x - 50) / GS) * GS + 50, y: Math.round((p.y - 50) / GS) * GS + 50 });
const open = blocked => (from, to) => !blocked.some(b => b.x === to.x && b.y === to.y);
const center = { x: 150, y: 50 };
const east = blocked => planPath({ center, dir: { x: 1, y: 0 }, size: GS, snapCenter: snap, isOpen: open(blocked) });

test("direction: east from one center to the next", () => {
  const d = direction({ x: 50, y: 50 }, { x: 150, y: 50 });
  assert.ok(near(d.x, 1) && near(d.y, 0));
});

test("direction: the same center gives none", () => {
  assert.equal(direction({ x: 1, y: 1 }, { x: 1, y: 1 }), null);
});

test("rotate: 90 degrees turns east to south (y down)", () => {
  const r = rotate({ x: 1, y: 0 }, 90);
  assert.ok(near(r.x, 0) && near(r.y, 1));
});

test("east with both squares open: 5 ft then 10 ft", () => {
  const path = east([]);
  assert.deepEqual(path.map(p => p.x), [250, 350]);
  assert.equal(distances(path).join(), "5,10");
});

test("blocked at 10 ft: stops at 5 ft", () => {
  assert.deepEqual(east([{ x: 350, y: 50 }]).map(p => p.x), [250]);
});

test("blocked at 5 ft: no push", () => {
  assert.equal(east([{ x: 250, y: 50 }]).length, 0);
});

test("diagonal: follows the line square by square", () => {
  const dir = direction({ x: 50, y: 50 }, { x: 150, y: 150 });
  const path = planPath({ center: { x: 150, y: 150 }, dir, size: GS, snapCenter: snap, isOpen: open([]) });
  assert.deepEqual(path.slice(0, 2).map(p => [p.x, p.y]), [[250, 250], [350, 350]]);
});

test("shallow angle: one square per 5 ft", () => {
  const dir = direction({ x: 50, y: 50 }, { x: 350, y: 150 });
  const path = planPath({ center: { x: 350, y: 150 }, dir, size: GS, snapCenter: snap, isOpen: open([]) });
  assert.equal(path.length, 2);
  path.forEach((p, i) => {
    const prev = i ? path[i - 1] : { x: 350, y: 150 };
    assert.equal(Math.max(Math.abs(p.x - prev.x), Math.abs(p.y - prev.y)), GS);
  });
});

const plan = blocked => dir => planPath({ center, dir, size: GS, snapCenter: snap, isOpen: open(blocked) });

test("PHB: blocked straight means no push and no slide", () => {
  const c = choosePath({ dir: { x: 1, y: 0 }, slide: false, plan: plan([{ x: 250, y: 50 }]) });
  assert.equal(c.path.length, 0);
  assert.equal(c.slid, 0);
});

test("slide house rule: slides 45 degrees when blocked straight", () => {
  const c = choosePath({ dir: { x: 1, y: 0 }, slide: true, plan: plan([{ x: 250, y: 50 }]) });
  assert.equal(c.path.length, 2);
  assert.equal(Math.abs(c.slid), 45);
});

test("slide house rule: straight wins when open", () => {
  const c = choosePath({ dir: { x: 1, y: 0 }, slide: true, plan: plan([]) });
  assert.equal(c.slid, 0);
  assert.equal(c.path.length, 2);
});

test("only Large or smaller can be pushed", () => {
  assert.ok(PUSHABLE.has("lg") && !PUSHABLE.has("huge") && !PUSHABLE.has("grg"));
});

test("8 compass directions", () => {
  assert.equal(Object.keys(COMPASS).length, 8);
});

// Foundry v14: a moving token's x and y follow the animation; _source is where it ends up.
const moving = { x: 130, y: 0, width: 1, height: 1, _source: { x: 200, y: 0, width: 1, height: 1 } };

test("saved position reads _source, not the animated x", () => {
  assert.equal(savedPosition(moving).x, 200);
});

test("center comes from the saved position of a moving token", () => {
  const c = centerOf(moving, GS);
  assert.equal(c.x, 250);
  assert.equal(c.y, 50);
});

test("center of a plain Large token without _source", () => {
  assert.equal(centerOf({ x: 0, y: 0, width: 2, height: 2 }, GS).x, 100);
});

test("direction uses saved positions while both tokens still slide", () => {
  const attacker = { x: 60, y: 0, width: 1, height: 1, _source: { x: 100, y: 0, width: 1, height: 1 } };
  const d = direction(centerOf(attacker, GS), centerOf(moving, GS));
  assert.ok(near(d.x, 1) && near(d.y, 0));
});

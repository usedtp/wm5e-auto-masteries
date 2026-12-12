// The live self-test's fixture capture (scripts/fixtures.mjs): what it saves and where. The live step itself
// (real dnd5e data, a real upload) runs only in Foundry.
import test from "node:test";
import assert from "node:assert/strict";
import { installWorld } from "usedtp-logger/test-kit";
import { fixtureData, fixtureName, saveFixture, FIXTURE_DIR } from "../scripts/fixtures.mjs";

installWorld({});
const doc = data => ({ toObject: () => structuredClone(data) });

test("the data holds each document as saved data, with the Foundry and dnd5e versions", () => {
  const d = fixtureData({ actor: doc({ name: "Test Fighter" }), roll: { toJSON: () => ({ total: 12 }) } });
  assert.equal(d.foundry, game.version);
  assert.equal(d.dnd5e, game.system.version);
  assert.deepEqual(d.actor, { name: "Test Fighter" });
  assert.deepEqual(d.roll, { total: 12 });
  assert.equal(d.spell, null);
});

test("the file name carries both versions and only safe characters", () => {
  assert.equal(fixtureName({ foundry: "14.370", dnd5e: "6.0.6" }), "foundry-14.370-dnd5e-6.0.6.json");
  assert.equal(fixtureName({ foundry: "14/1", dnd5e: "a b" }), "foundry-14_1-dnd5e-a_b.json");
});

test("saveFixture makes the folder and uploads the JSON there", async () => {
  const calls = [];
  const FP = { createDirectory: async (...a) => calls.push(["dir", ...a]), upload: async (src, dir, file) => { calls.push(["up", src, dir, file.name, await file.text()]); return { path: "x" }; } };
  const path = await saveFixture({ foundry: "14.370", dnd5e: "6.0.6", actor: { name: "A" } }, FP);
  assert.equal(path, `${FIXTURE_DIR}/foundry-14.370-dnd5e-6.0.6.json`);
  assert.deepEqual(calls[0].slice(0, 3), ["dir", "data", FIXTURE_DIR]);
  assert.equal(JSON.parse(calls[1][4]).actor.name, "A");
});

test("saveFixture carries on when the folder already exists, and throws when the upload is refused", async () => {
  const FP = { createDirectory: async () => { throw new Error("exists"); }, upload: async () => false };
  await assert.rejects(saveFixture({ foundry: "1", dnd5e: "2" }, FP), /upload refused/);
});

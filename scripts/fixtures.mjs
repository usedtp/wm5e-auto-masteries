// Real Foundry and dnd5e data for the Node tests: the live self-test saves one JSON file per Foundry and dnd5e
// version to Data/wm5e-auto-masteries-fixtures/, and a developer copies it into tests/fixtures/live/.
export const FIXTURE_DIR = "wm5e-auto-masteries-fixtures";

const plain = doc => (doc?.toObject ? doc.toObject() : doc?.toJSON ? doc.toJSON() : doc ?? null);

/** The documents as saved data, with the versions they came from. A missing document is null. */
export function fixtureData({ actor, weapon, spell, token, attackCard, roll }) {
  return {
    foundry: game.version, dnd5e: game.system?.version ?? null, captured: new Date().toISOString(),
    actor: plain(actor), weapon: plain(weapon), spell: plain(spell), token: plain(token), attackCard: plain(attackCard), roll: plain(roll)
  };
}

/** File name for this Foundry and dnd5e version. */
export const fixtureName = data => `foundry-${data.foundry}-dnd5e-${data.dnd5e}.json`.replace(/[^\w.-]/g, "_");

/** Save the data under Data/FIXTURE_DIR. Returns the saved path. Throws when Foundry refuses. */
export async function saveFixture(data, FP = foundry.applications.apps.FilePicker.implementation) {
  try { await FP.createDirectory("data", FIXTURE_DIR, {}); } catch { /* already there */ }
  const name = fixtureName(data);
  const file = new File([JSON.stringify(data, null, 1)], name, { type: "application/json" });
  const res = await FP.upload("data", FIXTURE_DIR, file, {}, { notify: false });
  if (!res) throw new Error(`upload refused: ${name}`);
  return `${FIXTURE_DIR}/${name}`;
}

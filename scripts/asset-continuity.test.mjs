import test from "node:test";
import assert from "node:assert/strict";
import { validateAssetContinuity } from "./asset-continuity.mjs";

const base = () => ({
  assetCatalog: [{ id: "hero-01", kind: "character", path: "assets/hero.png", version: "v1", description: "Hero in blue coat" }],
  scenes: [
    { id: "s1", assetRefs: [{ assetId: "hero-01", use: "wide establishing shot", state: "standing" }] },
    { id: "s2", assetRefs: [{ assetId: "hero-01", use: "close-up reaction", state: "standing" }] }
  ]
});

test("legacy manifests remain unchanged when no catalog is supplied", () => {
  assert.deepEqual(validateAssetContinuity({ scenes: [{ id: "s1" }] }), { enabled: false, assetCount: 0, references: 0, assets: [] });
});
test("validates stable asset identity and reports scene usage", () => {
  const report = validateAssetContinuity(base());
  assert.equal(report.assetCount, 1);
  assert.equal(report.references, 2);
  assert.deepEqual(report.assets[0].scenes, ["s1", "s2"]);
});
test("rejects duplicate asset IDs and incomplete catalog records", () => {
  const m = base(); m.assetCatalog.push({ ...m.assetCatalog[0] });
  assert.throws(() => validateAssetContinuity(m), /unique, non-empty stable id/);
});
test("rejects unknown scene references", () => {
  const m = base(); m.scenes[1].assetRefs[0].assetId = "missing";
  assert.throws(() => validateAssetContinuity(m), /unknown assetId/);
});
test("rejects shot reference kind mismatches and missing use", () => {
  const m = base(); m.scenes[0].assetRefs[0].kind = "prop"; m.scenes[0].assetRefs[0].use = "";
  assert.throws(() => validateAssetContinuity(m), /kind conflicts|needs a shot-specific use/);
});
test("requires explicit permission for character state variants", () => {
  const m = base(); m.scenes[1].assetRefs[0].state = "running";
  assert.throws(() => validateAssetContinuity(m), /stateChangesAllowed/);
  m.assetCatalog[0].stateChangesAllowed = true;
  assert.equal(validateAssetContinuity(m).references, 2);
});

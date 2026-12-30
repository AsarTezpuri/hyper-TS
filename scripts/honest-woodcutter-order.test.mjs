import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const manifest = JSON.parse(readFileSync(new URL("../examples/honest-woodcutter.json", import.meta.url), "utf8"));
const scenes = manifest.scenes;

test("Honest Woodcutter keeps the user's canonical img_01–img_16 order", () => {
  assert.equal(scenes.length, 16);
  assert.deepEqual(
    scenes.map(scene => scene.image),
    Array.from({ length: 16 }, (_, index) => "assets/images/img_" + String(index + 1).padStart(2, "0") + ".png")
  );
});

test("Honest Woodcutter preserves the critical pond and fairy chronology", () => {
  assert.match(scenes[0].description, /walks through the forest carrying his axe/i);
  assert.match(scenes[1].description, /chops into the tree stump/i);
  assert.match(scenes[2].description, /axe slips from the woodcutter's hands/i);
  assert.match(scenes[3].description, /drops into the pond/i);
  assert.match(scenes[4].description, /stares in shock/i);
  assert.match(scenes[5].description, /sits sadly beside the pond/i);
  assert.match(scenes[6].description, /golden light spreads across the pond/i);
  assert.match(scenes[7].description, /fairy emerges from the pond/i);
  assert.match(scenes[8].description, /woodcutter looks at the fairy and gestures toward the water/i);
});

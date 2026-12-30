import test from "node:test";
import assert from "node:assert/strict";
import { validateAnimationDirection } from "./animation-direction.mjs";

const base = {
  scenes: [{
    id: "forest-shot", duration: 6,
    characters: [{ id: "woodcutter" }],
    animationDirection: {
      attention: "The woodcutter's reaching hand",
      cameraRelationship: "subject-led",
      motionLayer: "character-layer",
      beats: [
        { at: 0, duration: 1, subject: "woodcutter", action: "anticipate", keyPose: "hand pauses above the falling axe", spacing: "held", reason: "Let the audience register the loss." },
        { at: 1, duration: 2, subject: "woodcutter", action: "move", keyPose: "fingers extend toward the axe", spacing: "ease-out", reason: "The reach follows the slipping object." }
      ]
    }
  }]
};

test("validates the real Line Art proof scene's director plan", async () => {
  const { readFile } = await import("node:fs/promises");
  const manifest = JSON.parse(await readFile(new URL("../examples/line-art-motion-proof.json", import.meta.url), "utf8"));
  const result = validateAnimationDirection(manifest);
  assert.equal(result.directedSceneCount, 1);
  assert.equal(result.beatCount, 5);
});

test("validates authored character animation direction and summarizes beats", () => {
  const result = validateAnimationDirection(base);
  assert.equal(result.directedSceneCount, 1);
  assert.equal(result.beatCount, 2);
  assert.equal(result.scenes[0].beats[1].subject, "woodcutter");
});

test("keeps scenes without a director plan backward-compatible", () => {
  const result = validateAnimationDirection({ scenes: [{ id: "still", duration: 4 }] });
  assert.equal(result.directedSceneCount, 0);
});

test("rejects character movement when the scene only supports camera motion", () => {
  const invalid = structuredClone(base);
  invalid.scenes[0].animationDirection.motionLayer = "camera-only";
  assert.throws(() => validateAnimationDirection(invalid), /conflicts with camera-only/);
});

test("rejects a beat that overruns the scene", () => {
  const invalid = structuredClone(base);
  invalid.scenes[0].animationDirection.beats[1].at = 5;
  assert.throws(() => validateAnimationDirection(invalid), /timing must fit inside the scene/);
});

test("rejects invented characters and missing visible key poses", () => {
  const invalidSubject = structuredClone(base);
  invalidSubject.scenes[0].animationDirection.beats[0].subject = "fairy";
  assert.throws(() => validateAnimationDirection(invalidSubject), /subject must be camera, environment or a character/);
  const invalidPose = structuredClone(base);
  invalidPose.scenes[0].animationDirection.beats[1].keyPose = "";
  assert.throws(() => validateAnimationDirection(invalidPose), /keyPose must describe/);
});

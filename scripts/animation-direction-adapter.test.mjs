import test from "node:test";
import assert from "node:assert/strict";
import { applyAnimationDirection } from "./animation-direction-adapter.mjs";

const scene = {
  id: "directed-scene",
  duration: 6,
  characters: [{ id: "hero", engine: "line-art", actions: [{ type: "wave", start: 2, duration: 1 }] }],
  animationDirection: {
    beats: [
      { at: 0, duration: 1, subject: "hero", action: "anticipate", keyPose: "Still before movement", spacing: "held" },
      { at: 2, duration: 1, subject: "hero", action: "react", keyPose: "Raised hand", spacing: "snappy" },
      { at: 4, duration: 1, subject: "hero", action: "settle", keyPose: "Short bow", spacing: "ease-in-out" }
    ]
  }
};

test("compiles director beats into Line Art pose actions", () => {
  const result = applyAnimationDirection(scene);
  assert.deepEqual(result.scene.characters[0].actions.map(a => a.type), ["wave", "stop", "bow"]);
  assert.equal(result.report.generated, 2);
  assert.equal(result.report.preserved, 1);
  assert.equal(result.scene.characters[0].actions[1].start, 0);
  assert.equal(result.scene.characters[0].actions[2].blendIn, 0.18);
});

test("react beats map the described visible pose instead of a generic gesture", () => {
  const input = { id: "pose-choice", duration: 3, characters: [{ id: "hero", engine: "line-art" }], animationDirection: { beats: [
    { at: 0, duration: 0.6, subject: "hero", action: "react", keyPose: "Character turns to face the doorway", spacing: "snappy" },
    { at: 1, duration: 0.6, subject: "hero", action: "react", keyPose: "The arm reaches and points toward the doorway", spacing: "ease-out" }
  ] } };
  const result = applyAnimationDirection(input);
  assert.deepEqual(result.scene.characters[0].actions.map(a => a.type), ["turn", "point"]);
});

test("does not mutate the source manifest or its authored action list", () => {
  const before = JSON.stringify(scene);
  applyAnimationDirection(scene);
  assert.equal(JSON.stringify(scene), before);
});

test("rejects a character beat when no compatible adapter exists", () => {
  const invalid = structuredClone(scene);
  invalid.characters[0].engine = "image";
  assert.throws(() => applyAnimationDirection(invalid), /compatible animation adapter/);
});

test("leaves camera and environment beats to their dedicated adapters", () => {
  const input = { id: "layers", duration: 2, characters: [], animationDirection: { beats: [
    { at: 0, duration: 1, subject: "camera", action: "move" },
    { at: 1, duration: 1, subject: "environment", action: "reveal" }
  ] } };
  const result = applyAnimationDirection(input);
  assert.equal(result.report.skipped, 2);
});

test("compiles move beats into timed gait windows instead of continuous walking", () => {
  const input = {
    id: "timed-walk", duration: 5,
    characters: [{ id: "walker", engine: "line-art", gait: "walk" }],
    animationDirection: { beats: [
      { at: 1, duration: 2, subject: "walker", action: "move", keyPose: "Walks toward the pond", spacing: "ease-in-out" }
    ] }
  };
  const result = applyAnimationDirection(input);
  assert.deepEqual(result.scene.characters[0].gaitWindows, [
    { type: "walk", start: 1, duration: 2, blendIn: 0.18, blendOut: 0.18 }
  ]);
  assert.equal(result.report.generated, 1);
  assert.equal(result.report.skipped, 0);
  assert.equal(result.report.beats[0].status, "compiled-gait-window");
  assert.equal(input.characters[0].gaitWindows, undefined);
});

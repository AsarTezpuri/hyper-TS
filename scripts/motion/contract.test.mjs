import test from "node:test";
import assert from "node:assert/strict";
import {
  MOTION_ACTION_TYPES,
  MOTION_GAITS,
  normalizeTimedMotionActions,
  motionPoseWeight,
  normalizeMotionCharacter,
  normalizeCharacterRig
} from "./contract.mjs";

test("shared motion contract exposes style-neutral actions and gait choices", () => {
  assert.ok(MOTION_ACTION_TYPES.includes("wave"));
  assert.ok(MOTION_ACTION_TYPES.includes("fall"));
  assert.deepEqual(MOTION_GAITS, ["walk", "shuffle", "run"]);
});

test("shared action timing normalizes blends and sorts actions", () => {
  const actions = normalizeTimedMotionActions([
    { type: "bow", start: 2, duration: 1 },
    { type: "wave", start: 0, duration: 1, repeat: 2 }
  ], 4);
  assert.equal(actions[0].type, "wave");
  assert.equal(actions[0].blendIn, 0.18);
  assert.equal(actions[0].blendOut, 0.22);
  assert.equal(actions[0].repeat, 2);
});

test("pose weight blends in, holds, and blends out", () => {
  const action = { start: 1, duration: 1, blendIn: 0.2, blendOut: 0.2 };
  assert.equal(motionPoseWeight(action, 0.99), 0);
  assert.equal(motionPoseWeight(action, 1), 0);
  assert.ok(motionPoseWeight(action, 1.15) > 0.8);
  assert.equal(motionPoseWeight(action, 1.5), 1);
  assert.ok(motionPoseWeight(action, 1.98) < 0.2);
  assert.equal(motionPoseWeight(action, 2), 0);
});

test("character motion contract validates lifetime, gait and actions", () => {
  const motion = normalizeMotionCharacter({
    id: "hero", gait: "run", facing: "left", speed: 1.4, strideLength: 1.2, easing: "ease-in-out", startAt: 1, duration: 2,
    actions: [{ type: "jump", start: 1.2, duration: 0.8 }]
  }, 4);
  assert.equal(motion.id, "hero");
  assert.equal(motion.gait, "run");
  assert.equal(motion.facing, "left");
  assert.equal(motion.speed, 1.4);
  assert.equal(motion.strideLength, 1.2);
  assert.equal(motion.easing, "ease-in-out");
  assert.equal(motion.actions.length, 1);
  const remaining = normalizeMotionCharacter({ id: "later", startAt: 1 }, 4);
  assert.equal(remaining.duration, 3);
  assert.throws(() => normalizeMotionCharacter({ id: "bad id" }, 4), /safe id/);
  assert.throws(() => normalizeMotionCharacter({ id: "hero", gait: "fly" }, 4), /gait/);
  assert.throws(() => normalizeMotionCharacter({ id: "hero", facing: "up" }, 4), /direction/);
  assert.throws(() => normalizeMotionCharacter({ id: "hero", speed: 8 }, 4), /direction/);
  assert.throws(() => normalizeMotionCharacter({ id: "hero", strideLength: 0 }, 4), /direction/);
  assert.throws(() => normalizeMotionCharacter({ id: "hero", startAt: 3, duration: 2 }, 4), /lifetime/);
});

test("shared motion contract rejects invalid timing and unknown actions", () => {
  assert.throws(() => normalizeTimedMotionActions([{ type: "teleport", duration: 1 }], 4), /Unsupported/);
  assert.throws(() => normalizeTimedMotionActions([{ type: "wave", start: 3.5, duration: 1 }], 4), /Invalid timing/);
  assert.throws(() => normalizeTimedMotionActions([{ type: "wave", duration: 1, blendIn: 0.8, blendOut: 0.4 }], 4), /blend values/);
});

test("articulated rig contract normalizes joints and attached artwork layers", () => {
  const rig = normalizeCharacterRig({
    id: "woodcutter",
    width: 1000,
    height: 1600,
    joints: [
      { id: "root", kind: "root", x: 0.5, y: 0.95 },
      { id: "pelvis", parent: "root", kind: "pelvis", x: 0.5, y: 0.62 },
      { id: "chest", parent: "pelvis", kind: "chest", x: 0.5, y: 0.42 },
      { id: "head", parent: "chest", kind: "head", x: 0.5, y: 0.2, minAngle: -25, maxAngle: 25 },
      { id: "left-shoulder", parent: "chest", kind: "shoulder", x: 0.35, y: 0.4 },
      { id: "left-elbow", parent: "left-shoulder", kind: "elbow", x: 0.22, y: 0.55 }
    ],
    layers: [
      { id: "torso-art", joint: "chest", zIndex: 2, asset: "characters/woodcutter/torso.png" },
      { id: "head-art", joint: "head", zIndex: 3, asset: "characters/woodcutter/head.png" }
    ]
  });
  assert.equal(rig.joints.length, 6);
  assert.equal(rig.layers[1].joint, "head");
  assert.equal(rig.joints[3].minAngle, -25);
});

test("articulated rig contract rejects missing parents, cycles, duplicate ids and bad anchors", () => {
  assert.throws(() => normalizeCharacterRig({
    id: "hero", joints: [{ id: "root", kind: "root", x: 0.5, y: 0.5 }, { id: "arm", parent: "missing", x: 0.2, y: 0.3 }]
  }), /missing parent/);
  assert.throws(() => normalizeCharacterRig({
    id: "hero", joints: [
      { id: "root", kind: "root", x: 0.5, y: 0.5 },
      { id: "island-a", parent: "island-b", x: 0.2, y: 0.3 },
      { id: "island-b", parent: "island-a", x: 0.3, y: 0.4 }
    ]
  }), /joint cycle/);
  assert.throws(() => normalizeCharacterRig({
    id: "hero", joints: [{ id: "root", kind: "root", x: 0.5, y: 0.5 }, { id: "root", parent: "root", x: 0.2, y: 0.3 }]
  }), /duplicate joint id/);
  assert.throws(() => normalizeCharacterRig({
    id: "hero", joints: [{ id: "root", kind: "root", x: 1.2, y: 0.5 }]
  }), /invalid joint data/);
  assert.throws(() => normalizeCharacterRig({
    id: "hero", joints: [{ id: "root", kind: "root", x: 0.5, y: 0.5 }], layers: [{ id: "coat", joint: "unknown" }]
  }), /invalid layer/);
});

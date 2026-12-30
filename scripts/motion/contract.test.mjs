import test from "node:test";
import assert from "node:assert/strict";
import {
  MOTION_ACTION_TYPES,
  MOTION_GAITS,
  normalizeTimedMotionActions,
  motionPoseWeight,
  normalizeMotionCharacter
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
    id: "hero", gait: "run", startAt: 1, duration: 2,
    actions: [{ type: "jump", start: 1.2, duration: 0.8 }]
  }, 4);
  assert.equal(motion.id, "hero");
  assert.equal(motion.gait, "run");
  assert.equal(motion.actions.length, 1);
  const remaining = normalizeMotionCharacter({ id: "later", startAt: 1 }, 4);
  assert.equal(remaining.duration, 3);
  assert.throws(() => normalizeMotionCharacter({ id: "bad id" }, 4), /safe id/);
  assert.throws(() => normalizeMotionCharacter({ id: "hero", gait: "fly" }, 4), /gait/);
  assert.throws(() => normalizeMotionCharacter({ id: "hero", startAt: 3, duration: 2 }, 4), /lifetime/);
});

test("shared motion contract rejects invalid timing and unknown actions", () => {
  assert.throws(() => normalizeTimedMotionActions([{ type: "teleport", duration: 1 }], 4), /Unsupported/);
  assert.throws(() => normalizeTimedMotionActions([{ type: "wave", start: 3.5, duration: 1 }], 4), /Invalid timing/);
  assert.throws(() => normalizeTimedMotionActions([{ type: "wave", duration: 1, blendIn: 0.8, blendOut: 0.4 }], 4), /blend values/);
});

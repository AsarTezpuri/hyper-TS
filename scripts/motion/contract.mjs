/**
 * Hyper-TS shared motion contract.
 * Keeps timing and transition semantics independent from any visual-style adapter.
 */

export const MOTION_ACTION_TYPES = Object.freeze([
  "idle", "wave", "point", "explain", "bow", "turn",
  "stop", "sit", "rise", "jump", "fall"
]);

export const MOTION_GAITS = Object.freeze(["walk", "shuffle", "run"]);

const finite = (value) => Number.isFinite(Number(value));
const safeId = (value) => /^[a-z0-9-]+$/.test(value || "");

export function normalizeTimedMotionActions(items, sceneDuration, allowedTypes = MOTION_ACTION_TYPES) {
  if (!finite(sceneDuration) || Number(sceneDuration) <= 0) {
    throw new Error("Motion contract needs a positive scene duration.");
  }
  if (items != null && !Array.isArray(items)) {
    throw new Error("Motion actions must be an array.");
  }
  return (items || []).map((item, index) => {
    if (!item || !allowedTypes.includes(item.type)) {
      throw new Error("Unsupported motion action at index " + index + ".");
    }
    const start = Number(item.start ?? 0);
    const duration = Number(item.duration ?? 0.6);
    const requestedRepeat = Number(item.repeat ?? 1);
    const blendIn = Number(item.blendIn ?? Math.min(0.18, duration * 0.25));
    const blendOut = Number(item.blendOut ?? Math.min(0.22, duration * 0.25));
    if (!finite(start) || !finite(duration) || !finite(requestedRepeat) ||
        !finite(blendIn) || !finite(blendOut) || start < 0 || duration <= 0 ||
        requestedRepeat < 1 || blendIn < 0 || blendOut < 0 ||
        blendIn + blendOut > duration || start + duration > Number(sceneDuration) + 0.001) {
      throw new Error("Invalid timing or blend values for motion action " + index + ".");
    }
    return {
      type: item.type,
      start,
      duration,
      blendIn,
      blendOut,
      repeat: Math.max(1, Math.min(8, Math.floor(requestedRepeat)))
    };
  }).sort((a, b) => a.start - b.start);
}

/** Returns a 0..1 pose weight: blend-in, hold, then blend-out. */
export function motionPoseWeight(action, time) {
  if (!action || !finite(time)) return 0;
  const elapsed = Number(time) - action.start;
  const remaining = action.start + action.duration - Number(time);
  if (elapsed < 0 || remaining < 0) return 0;
  const smoothstep = (value) => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  };
  const blendIn = action.blendIn > 0 ? smoothstep(elapsed / action.blendIn) : 1;
  const blendOut = action.blendOut > 0 ? smoothstep(remaining / action.blendOut) : 1;
  return Math.min(blendIn, blendOut);
}

export function normalizeMotionCharacter(character, sceneDuration) {
  if (!character || !safeId(character.id)) {
    throw new Error("Motion character needs a safe id.");
  }
  const gait = character.gait ?? "walk";
  if (!MOTION_GAITS.includes(gait)) {
    throw new Error("Unsupported motion gait: " + gait + ".");
  }
  const startAt = Number(character.startAt ?? 0);
  const duration = Number(character.duration ?? (Number(sceneDuration) - startAt));
  const facing = character.facing ?? "right";
  const speed = Number(character.speed ?? 1);
  const strideLength = Number(character.strideLength ?? 1);
  const easing = character.easing ?? "linear";
  const allowedEasing = ["linear", "ease-in", "ease-out", "ease-in-out", "smooth"];
  if (!finite(startAt) || !finite(duration) || startAt < 0 || duration <= 0 ||
      startAt + duration > Number(sceneDuration) + 0.001) {
    throw new Error("Invalid motion character lifetime.");
  }
  if (!["left", "right"].includes(facing) || !finite(speed) || speed < 0.1 || speed > 4 ||
      !finite(strideLength) || strideLength < 0.1 || strideLength > 2.5 ||
      !allowedEasing.includes(easing)) {
    throw new Error("Invalid motion character direction, speed, stride length or easing.");
  }
  return {
    id: character.id,
    gait,
    facing,
    speed,
    strideLength,
    easing,
    startAt,
    duration,
    actions: normalizeTimedMotionActions(character.actions, sceneDuration)
  };
}

const JOINT_KINDS = new Set([
  "root", "pelvis", "spine", "chest", "neck", "head",
  "shoulder", "elbow", "wrist", "hip", "knee", "ankle", "custom"
]);

/**
 * Validate a style-neutral 2D character rig.
 * Joint coordinates are normalized to the rig's 0..1 canvas.
 * Layers attach artwork to a joint; renderers decide how to deform it.
 */
export function normalizeCharacterRig(rig) {
  if (!rig || !safeId(rig.id)) throw new Error("Character rig needs a safe id.");
  const width = Number(rig.width ?? 1);
  const height = Number(rig.height ?? 1);
  if (!finite(width) || !finite(height) || width <= 0 || height <= 0) {
    throw new Error("Character rig needs positive canvas dimensions.");
  }
  if (!Array.isArray(rig.joints) || rig.joints.length < 1) {
    throw new Error("Character rig needs at least one joint.");
  }
  const byId = new Map();
  const joints = rig.joints.map((joint, index) => {
    if (!joint || !safeId(joint.id) || byId.has(joint.id)) {
      throw new Error("Character rig has an invalid or duplicate joint id at index " + index + ".");
    }
    const kind = joint.kind ?? "custom";
    const x = Number(joint.x);
    const y = Number(joint.y);
    const minAngle = joint.minAngle == null ? null : Number(joint.minAngle);
    const maxAngle = joint.maxAngle == null ? null : Number(joint.maxAngle);
    if (!JOINT_KINDS.has(kind) || !finite(x) || !finite(y) || x < 0 || x > 1 || y < 0 || y > 1 ||
        (minAngle !== null && !finite(minAngle)) || (maxAngle !== null && !finite(maxAngle)) ||
        (minAngle !== null && maxAngle !== null && minAngle > maxAngle)) {
      throw new Error("Character rig has invalid joint data for " + joint.id + ".");
    }
    const normalized = { id: joint.id, parent: joint.parent ?? null, kind, x, y, minAngle, maxAngle };
    byId.set(joint.id, normalized);
    return normalized;
  });
  const roots = joints.filter(joint => joint.parent === null);
  if (roots.length !== 1) throw new Error("Character rig must have exactly one root joint.");
  for (const joint of joints) {
    if (joint.parent !== null && !byId.has(joint.parent)) {
      throw new Error("Character rig joint " + joint.id + " references missing parent " + joint.parent + ".");
    }
    if (joint.parent === joint.id) throw new Error("Character rig joint cannot parent itself: " + joint.id + ".");
  }
  for (const joint of joints) {
    const visited = new Set();
    let cursor = joint;
    while (cursor.parent !== null) {
      if (visited.has(cursor.id)) throw new Error("Character rig contains a joint cycle at " + cursor.id + ".");
      visited.add(cursor.id);
      cursor = byId.get(cursor.parent);
    }
  }
  const layerIds = new Set();
  const layers = (rig.layers ?? []).map((layer, index) => {
    if (!layer || !safeId(layer.id) || layerIds.has(layer.id) || !byId.has(layer.joint)) {
      throw new Error("Character rig has an invalid layer or joint reference at index " + index + ".");
    }
    const zIndex = Number(layer.zIndex ?? 0);
    if (!finite(zIndex)) throw new Error("Character rig layer has invalid zIndex: " + layer.id + ".");
    layerIds.add(layer.id);
    return { id: layer.id, joint: layer.joint, zIndex, asset: layer.asset == null ? null : String(layer.asset) };
  });
  return { id: rig.id, width, height, joints, layers };
}

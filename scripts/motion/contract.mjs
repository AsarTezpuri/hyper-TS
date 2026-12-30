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
  if (!finite(startAt) || !finite(duration) || startAt < 0 || duration <= 0 ||
      startAt + duration > Number(sceneDuration) + 0.001) {
    throw new Error("Invalid motion character lifetime.");
  }
  return {
    id: character.id,
    gait,
    startAt,
    duration,
    actions: normalizeTimedMotionActions(character.actions, sceneDuration)
  };
}

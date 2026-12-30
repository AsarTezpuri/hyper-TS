const PRESETS = {
  idle: { body: 0.8, head: -1.5, leftArm: 1, rightArm: -1, leftLeg: 0, rightLeg: 0 },
  wave: { body: 0, head: -5, leftArm: 0, rightArm: -58, leftLeg: 0, rightLeg: 0 },
  point: { body: -2, head: -8, leftArm: 0, rightArm: -42, leftLeg: 0, rightLeg: 0 },
  explain: { body: 1, head: -3, leftArm: 28, rightArm: -28, leftLeg: 0, rightLeg: 0 },
  bow: { body: 18, head: 22, leftArm: 12, rightArm: -12, leftLeg: 0, rightLeg: 0 },
  turn: { body: 0, head: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, facing: -1 },
  stop: { body: -7, head: -5, leftArm: -18, rightArm: 18, leftLeg: 12, rightLeg: -12 },
  sit: { body: 8, head: 2, leftArm: 10, rightArm: -10, leftLeg: 58, rightLeg: 58 },
  rise: { body: -8, head: -3, leftArm: -12, rightArm: 12, leftLeg: -48, rightLeg: -48 },
  jump: { body: -12, head: -8, leftArm: -48, rightArm: 48, leftLeg: -35, rightLeg: 35 },
  fall: { body: 72, head: 28, leftArm: -72, rightArm: 72, leftLeg: 42, rightLeg: -42 }
};

const safeId = (id) => /^[a-z0-9-]+$/.test(id || "");
const finite = (value) => Number.isFinite(Number(value));

export function normalizeLineArtActions(character, sceneDuration) {
  const actions = Array.isArray(character.actions) ? character.actions : [];
  return actions.map((item, index) => {
    if (!item || !PRESETS[item.type]) throw new Error("Unsupported line-art action at index " + index + ".");
    const start = Number(item.start ?? 0);
    const duration = Number(item.duration ?? 0.6);
    const requestedRepeat = Number(item.repeat ?? 1);
    const blendIn = Number(item.blendIn ?? Math.min(0.18, duration * 0.25));
    const blendOut = Number(item.blendOut ?? Math.min(0.22, duration * 0.25));
    if (!finite(start) || !finite(duration) || !finite(requestedRepeat) || !finite(blendIn) || !finite(blendOut) ||
        start < 0 || duration <= 0 || requestedRepeat < 1 || blendIn < 0 || blendOut < 0 ||
        blendIn + blendOut > duration || start + duration > sceneDuration + 0.001) {
      throw new Error("Invalid timing or blend values for line-art action " + index + ".");
    }
    return { type: item.type, start, duration, blendIn, blendOut, repeat: Math.max(1, Math.min(8, Math.floor(requestedRepeat))) };
  }).sort((a, b) => a.start - b.start);
}

export function lineArtActionTimeline(character, sceneDuration) {
  if (!safeId(character.id)) throw new Error("Line-art action needs a safe character id.");
  const actions = normalizeLineArtActions(character, sceneDuration);
  const id = character.id;
  const statements = [];
  for (const action of actions) {
    const pose = PRESETS[action.type];
    const at = action.start.toFixed(4);
    const end = (action.start + action.duration).toFixed(4);
    const add = (selector, rotation, origin) => {
      if (!rotation) return;
      const target = '"#' + id + '-lineart-' + selector + '"';
      if (action.blendIn > 0) {
        statements.push('tl.to(' + target + ',{rotation:' + rotation + ',transformOrigin:"' + origin + '",duration:' + action.blendIn.toFixed(3) + ',ease:"power2.out"},' + at + ');');
      } else {
        statements.push('tl.set(' + target + ',{rotation:' + rotation + ',transformOrigin:"' + origin + '"},' + at + ');');
      }
      if (action.blendOut > 0) {
        statements.push('tl.to(' + target + ',{rotation:0,duration:' + action.blendOut.toFixed(3) + ',ease:"power2.inOut"},' + (action.start + action.duration - action.blendOut).toFixed(4) + ');');
      } else {
        statements.push('tl.set(' + target + ',{rotation:0},' + end + ');');
      }
    };
    add("head", pose.head, "50% 75%");
    add("body", pose.body, "50% 50%");
    add("arm-a", pose.leftArm, "35% 10%");
    add("arm-b", pose.rightArm, "35% 10%");
    add("leg-a", pose.leftLeg, "50% 8%");
    add("leg-b", pose.rightLeg, "50% 8%");
    if (action.type === "wave") {
      statements.push('tl.to("#' + id + '-lineart-arm-b",{rotation:-76,repeat:' + (action.repeat - 1) + ',yoyo:true,duration:0.12,ease:"sine.inOut"},' + (action.start + action.duration * 0.25).toFixed(4) + ');');
    }
    if (action.type === "idle" && action.repeat > 1) {
      statements.push('tl.to("#' + id + '-lineart-body",{scaleY:1.025,repeat:' + (action.repeat - 1) + ',yoyo:true,duration:' + (action.duration / (action.repeat * 2)).toFixed(3) + ',ease:"sine.inOut"},' + at + ');');
    }
    if (pose.facing) {
      statements.push('tl.to("#' + id + '-lineart",{scaleX:-1,duration:' + action.duration.toFixed(3) + ',ease:"power2.inOut"},' + at + ');');
      statements.push('tl.set("#' + id + '-lineart",{scaleX:1},' + end + ');');
    }
  }
  return statements.join("");
}

export const LINE_ART_ACTION_PRESETS = Object.freeze(Object.keys(PRESETS));

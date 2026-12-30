const PRESETS = {
  idle: { body: 0, head: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 },
  wave: { body: 0, head: -5, leftArm: 0, rightArm: -58, leftLeg: 0, rightLeg: 0 },
  point: { body: -2, head: -8, leftArm: 0, rightArm: -42, leftLeg: 0, rightLeg: 0 },
  explain: { body: 1, head: -3, leftArm: 28, rightArm: -28, leftLeg: 0, rightLeg: 0 },
  bow: { body: 18, head: 22, leftArm: 12, rightArm: -12, leftLeg: 0, rightLeg: 0 },
  turn: { body: 0, head: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, facing: -1 }
};

const safeId = (id) => /^[a-z0-9-]+$/.test(id || "");
const finite = (value) => Number.isFinite(Number(value));

export function normalizeLineArtActions(character, sceneDuration) {
  const actions = Array.isArray(character.actions) ? character.actions : [];
  return actions.map((item, index) => {
    if (!item || !PRESETS[item.type]) throw new Error("Unsupported line-art action at index " + index + ".");
    const start = Number(item.start ?? 0);
    const duration = Number(item.duration ?? 0.6);
    if (!finite(start) || !finite(duration) || start < 0 || duration <= 0 || start + duration > sceneDuration + 0.001) {
      throw new Error("Invalid timing for line-art action " + index + ".");
    }
    return { type: item.type, start, duration, repeat: Math.max(1, Math.min(8, Math.floor(Number(item.repeat ?? 1)))) };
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
      statements.push('tl.to("#' + id + '-lineart-' + selector + '",{rotation:' + rotation + ',transformOrigin:"' + origin + '",duration:' + (action.duration / 2).toFixed(3) + ',ease:"power2.inOut"},' + at + ');');
      statements.push('tl.to("#' + id + '-lineart-' + selector + '",{rotation:0,duration:' + (action.duration / 2).toFixed(3) + ',ease:"power2.inOut"},' + (action.start + action.duration / 2).toFixed(4) + ');');
    };
    add("head", pose.head, "50% 75%");
    add("body", pose.body, "50% 50%");
    add("arm-a", pose.leftArm, "35% 10%");
    add("arm-b", pose.rightArm, "35% 10%");
    if (action.type === "wave") {
      statements.push('tl.to("#' + id + '-lineart-arm-b",{rotation:-76,repeat:' + (action.repeat - 1) + ',yoyo:true,duration:0.12,ease:"sine.inOut"},' + (action.start + action.duration * 0.25).toFixed(4) + ');');
    }
    if (pose.facing) {
      statements.push('tl.to("#' + id + '-lineart",{scaleX:-1,duration:' + action.duration.toFixed(3) + ',ease:"power2.inOut"},' + at + ');');
      statements.push('tl.set("#' + id + '-lineart",{scaleX:1},' + end + ');');
    }
  }
  return statements.join("");
}

export const LINE_ART_ACTION_PRESETS = Object.freeze(Object.keys(PRESETS));

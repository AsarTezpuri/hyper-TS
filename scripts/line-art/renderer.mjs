
import { gait } from "./upstream/gait.ts";
import { lineArtActionTimeline } from "./actions.mjs";
import { motionPoseWeight, normalizeMotionCharacter, normalizeTimedMotionActions } from "../motion/contract.mjs";

const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" })[ch]);
const num = (value) => Number(value).toFixed(2);
const pathFor = (points) => "M" + points.map(([x,y]) => num(x) + " " + num(y)).join(" L");
const GAIT_SUPPRESSING_ACTIONS = new Set(["stop", "sit", "rise", "jump", "fall"]);

export function lineArtGaitDrive(time, actions, gaitWindows = null) {
  let drive = 1;
  if (gaitWindows !== null) {
    drive = gaitWindows.reduce((weight, window) => Math.max(weight, motionPoseWeight(window, time)), 0);
  }
  for (const action of actions) {
    if (!GAIT_SUPPRESSING_ACTIONS.has(action.type)) continue;
    drive = Math.min(drive, 1 - motionPoseWeight(action, time));
  }
  return Math.max(0, Math.min(1, drive));
}

export function lineArtGaitOptions(motion) {
  const base = gait({ kind: motion.gait });
  return {
    kind: motion.gait,
    period: base.period / motion.speed,
    stride: base.stride * motion.strideLength
  };
}

export function lineArtCharacterMarkup(character) {
  const id = character.id;
  const stroke = esc(character.stroke || "#202020");
  const fill = esc(character.fill || "#f8f5ec");
  const width = Number(character.lineWidth ?? 2.1);
  const scale = Number(character.scale ?? 1);
  const left = Number(character.left ?? 42);
  const top = Number(character.top ?? 38);
  if (!/^[a-z0-9-]+$/.test(id || "")) throw new Error("Line-art character needs a safe id.");
  if (![width, scale, left, top].every(Number.isFinite) || width <= 0 || scale <= 0) throw new Error("Invalid line-art character dimensions.");
  return '<svg id="' + id + '-lineart" viewBox="0 0 100 150" aria-label="Animated line-art character" style="position:absolute;left:' + left + '%;top:' + top + '%;width:' + Number(character.width ?? 16) + '%;height:' + Number(character.height ?? 48) + '%;overflow:visible;transform-origin:50% 50%;">' +
    '<g fill="none" stroke="' + stroke + '" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round">' +
    '<g id="' + id + '-lineart-body" style="transform-box:fill-box;transform-origin:50% 100%"><path id="' + id + '-lineart-body-shape" d="M40 43 Q28 51 31 70 L49 70 Q52 51 40 43Z" fill="' + fill + '"/></g>' +
    '<g id="' + id + '-lineart-head" style="transform-box:fill-box;transform-origin:50% 100%"><circle id="' + id + '-lineart-head-shape" cx="40" cy="29" r="12" fill="' + fill + '"/></g>' +
    '<g id="' + id + '-lineart-arm-a" style="transform-box:fill-box;transform-origin:50% 8%"><path id="' + id + '-lineart-arm-a-shape" d="M34 49 L24 69 L22 82"/></g>' +
    '<g id="' + id + '-lineart-arm-b" style="transform-box:fill-box;transform-origin:50% 8%"><path id="' + id + '-lineart-arm-b-shape" d="M46 49 L56 69 L58 82"/></g>' +
    '<g id="' + id + '-lineart-leg-a" style="transform-box:fill-box;transform-origin:50% 8%"><path id="' + id + '-lineart-leg-a-shape" d="M40 70 L29 94 L28 119"/></g>' +
    '<g id="' + id + '-lineart-leg-b" style="transform-box:fill-box;transform-origin:50% 8%"><path id="' + id + '-lineart-leg-b-shape" d="M40 70 L51 94 L52 119"/></g>' +
    '<path id="' + id + '-lineart-foot-a-shape" d="M28 119 l-7 1"/>' +
    '<path id="' + id + '-lineart-foot-b-shape" d="M52 119 l7 1"/>' +
    '</g></svg>';
}

export function lineArtCharacterTimeline(character, duration, fps = 12) {
  const motion = normalizeMotionCharacter(character, duration);
  const id = motion.id;
  const solver = gait(lineArtGaitOptions(motion));
  const rate = Math.max(4, Math.min(24, Number(fps) || 12));
  const startAt = motion.startAt;
  const activeDuration = Math.max(0, Math.min(duration, startAt + motion.duration) - startAt);
  if (!activeDuration) return "";
  const scale = Number(character.scale ?? 1);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error("Invalid line-art character scale.");
  const statements = [
    'tl.set("#' + id + '-lineart",{xPercent:-50,yPercent:-50,scale:' + scale + ',scaleX:' + (motion.facing === "left" ? -1 : 1) + '},0);'
  ];
  const actions = motion.actions;
  const gaitWindows = character.gaitWindows == null
    ? null
    : normalizeTimedMotionActions(character.gaitWindows, duration, ["walk"]);
  for (let i = 0; i <= Math.ceil(activeDuration * rate); i++) {
    const local = Math.min(activeDuration, i / rate);
    const absoluteTime = startAt + local;
    const pose = solver.pose(local / solver.period, lineArtGaitDrive(absoluteTime, actions, gaitWindows));
    const leftFoot = pose.feet[0], rightFoot = pose.feet[1];
    const leftLeg = pathFor([pose.hip, leftFoot.knee, leftFoot.ankle]);
    const rightLeg = pathFor([pose.hip, rightFoot.knee, rightFoot.ankle]);
    const leftShoe = pathFor([leftFoot.ankle, [leftFoot.ankle[0] - 7, leftFoot.ankle[1] + Math.tan(leftFoot.pitch * Math.PI / 180) * 7]]);
    const rightShoe = pathFor([rightFoot.ankle, [rightFoot.ankle[0] - 7, rightFoot.ankle[1] + Math.tan(rightFoot.pitch * Math.PI / 180) * 7]]);
    const armSwing = Math.sin(local / solver.period * Math.PI * 2) * 8;
    const at = startAt + local;
    const previousLocal = i === 0 ? local : Math.min(activeDuration, (i - 1) / rate);
    const stepDuration = Math.max(0, local - previousLocal);
    const samplePath = (part, path) => {
      const selector = '"#' + id + '-lineart-' + part + '-shape"';
      const attr = '{attr:{d:' + JSON.stringify(path) + '}}';
      if (i === 0 || stepDuration === 0) statements.push('tl.set(' + selector + ',' + attr + ',' + at.toFixed(4) + ');');
      else statements.push('tl.to(' + selector + ',{attr:{d:' + JSON.stringify(path) + '},duration:' + stepDuration.toFixed(4) + ',ease:"none"},' + (startAt + previousLocal).toFixed(4) + ');');
    };
    samplePath("leg-a", leftLeg);
    samplePath("leg-b", rightLeg);
    samplePath("foot-a", leftShoe);
    samplePath("foot-b", rightShoe);
    samplePath("arm-a", pathFor([[34,49],[24,69],[22 + armSwing,82]]));
    samplePath("arm-b", pathFor([[46,49],[56,69],[58 - armSwing,82]]));
  }
  return statements.join("") + lineArtActionTimeline(character, duration, motion.easing, motion.facing);
}

export function lineArtStyles() {
  return '.line-art-character{pointer-events:none;filter:drop-shadow(0 1px 1px rgba(0,0,0,.12))}';
}

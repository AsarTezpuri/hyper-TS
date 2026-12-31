const DIRECTED_ACTIONS = Object.freeze({
  anticipate: "stop",
  move: null,
  hold: "idle",
  settle: "bow",
  react: "wave",
  reveal: "rise",
  transfer: "point",
  "follow-through": "bow"
});

const BLENDS = Object.freeze({
  even: [0.12, 0.12],
  "ease-in": [0.22, 0.06],
  "ease-out": [0.06, 0.22],
  "ease-in-out": [0.18, 0.18],
  snappy: [0.04, 0.08],
  held: [0.08, 0.08]
});

const RASTER_EASING = Object.freeze({
  even: "linear", "ease-in": "ease-in", "ease-out": "ease-out",
  "ease-in-out": "ease-in-out", snappy: "ease-out", held: "ease-in-out"
});

function addRasterRigPose(character, beat, poses) {
  if (!character.rig || !Array.isArray(character.rig.joints) || !character.rigBindings) {
    throw new Error("Raster-rig character " + character.id + " needs rig joints and explicit rigBindings for director animation.");
  }
  const jointIds = new Set(character.rig.joints.map(joint => joint.id));
  const resolved = poses.map(([binding, angle]) => {
    const jointId = character.rigBindings[binding];
    if (!jointId || !jointIds.has(jointId)) {
      throw new Error("Raster-rig character " + character.id + " is missing rig binding: " + binding + ".");
    }
    return { jointId, angle };
  });
  const start = Number(beat.at), duration = Number(beat.duration), end = start + duration;
  const tracks = (character.rigTracks || []).map(track => ({ ...track, keyframes: [...(track.keyframes || [])] }));
  const overlaps = resolved.some(({ jointId }) => {
    const track = tracks.find(item => item.joint === jointId);
    return (track?.keyframes || []).some(frame => start < Number(frame.at) + Number(frame.duration) && Number(frame.at) < end);
  });
  if (overlaps) return false;
  const [, blendOutRaw] = BLENDS[beat.spacing] || BLENDS.even;
  const blendOut = Math.min(blendOutRaw, duration / 2);
  const holdDuration = duration - blendOut;
  const easing = RASTER_EASING[beat.spacing] || "linear";
  for (const { jointId, angle } of resolved) {
    let track = tracks.find(item => item.joint === jointId);
    if (!track) { track = { joint: jointId, keyframes: [] }; tracks.push(track); }
    track.keyframes.push({ at: start, duration: holdDuration, angle, easing });
    if (blendOut > 0) track.keyframes.push({ at: start + holdDuration, duration: blendOut, angle: 0, easing: "ease-in-out" });
    track.keyframes.sort((a, b) => a.at - b.at);
  }
  character.rigTracks = tracks;
  return true;
}

function addRasterRigWalk(character, beat) {
  const bindings = character.rigBindings || {};
  const poses = [];
  for (const key of ["leftHip", "rightHip"]) {
    if (!bindings[key]) throw new Error("Raster-rig character " + character.id + " needs rig binding: " + key + ".");
    poses.push([key, 0]);
  }
  for (const key of ["leftKnee", "rightKnee"]) if (bindings[key]) poses.push([key, 0]);
  const jointIds = new Set(character.rig?.joints?.map(joint => joint.id) || []);
  for (const [key] of poses) if (!jointIds.has(bindings[key])) {
    throw new Error("Raster-rig character " + character.id + " has an invalid rig binding: " + key + ".");
  }
  const start = Number(beat.at), duration = Number(beat.duration), end = start + duration;
  const tracks = (character.rigTracks || []).map(track => ({ ...track, keyframes: [...(track.keyframes || [])] }));
  if (poses.some(([key]) => (tracks.find(track => track.joint === bindings[key])?.keyframes || [])
    .some(frame => start < Number(frame.at) + Number(frame.duration) && Number(frame.at) < end))) return false;
  const steps = [
    { leftHip: -18, rightHip: 18, leftKnee: 22, rightKnee: 0 },
    { leftHip: 0, rightHip: 0, leftKnee: 0, rightKnee: 22 },
    { leftHip: 18, rightHip: -18, leftKnee: 22, rightKnee: 0 },
    { leftHip: 0, rightHip: 0, leftKnee: 0, rightKnee: 0 }
  ];
  const interval = duration / steps.length;
  for (const [key] of poses) {
    let track = tracks.find(item => item.joint === bindings[key]);
    if (!track) { track = { joint: bindings[key], keyframes: [] }; tracks.push(track); }
    steps.forEach((step, index) => track.keyframes.push({
      at: start + interval * index, duration: interval, angle: step[key] ?? 0, easing: "linear"
    }));
    track.keyframes.sort((a, b) => a.at - b.at);
  }
  character.rigTracks = tracks;
  return true;
}

function rasterRigBeat(character, beat) {
  if (beat.action === "hold") return "held-no-op";
  if (beat.action === "move") return addRasterRigWalk(character, beat) ? "compiled-raster-walk" : "preserved-authored-rig-track";
  let poses;
  if (beat.action === "anticipate") poses = [["torso", 4], ["head", -3]];
  else if (beat.action === "settle") poses = [["torso", 12], ["head", 8]];
  else if (beat.action === "reveal") poses = [["torso", -8], ["head", -4]];
  else if (beat.action === "transfer") poses = [["rightArm", -40], ["rightElbow", -5]];
  else if (beat.action === "follow-through") poses = [["torso", -5]];
  else if (beat.action === "react") {
    const pose = String(beat.keyPose || "").toLowerCase();
    if (/wave|greet|raised hand/.test(pose)) poses = [[character.rigBindings?.rightArm ? "rightArm" : "leftArm", -55], [character.rigBindings?.rightElbow ? "rightElbow" : "leftElbow", -25]];
    else if (/turn|face|look toward/.test(pose)) poses = [["head", 18]];
    else if (/point|reach|indicat/.test(pose)) poses = [["rightArm", -35], ["rightElbow", -5]];
    else poses = [["leftArm", -25], ["rightArm", 25]];
  } else throw new Error("No raster-rig pose mapping for director action: " + beat.action);
  return addRasterRigPose(character, beat, poses) ? "compiled-raster-rig" : "preserved-authored-rig-track";
}

/**
 * Compile director beats into real Line Art pose actions.
 * Existing hand-authored actions win when they occupy the same time window.
 */
export function applyAnimationDirection(scene) {
  const plan = scene.animationDirection;
  if (!plan) return { scene, report: { sceneId: scene.id, generated: 0, preserved: 0, skipped: 0, beats: [] } };
  const characters = (scene.characters || []).map(character => ({ ...character, actions: [...(character.actions || [])], rigTracks: (character.rigTracks || []).map(track => ({ ...track, keyframes: [...(track.keyframes || [])] })) }));
  const byId = new Map(characters.map(character => [character.id, character]));
  const report = { sceneId: scene.id, generated: 0, preserved: 0, skipped: 0, beats: [] };

  for (const beat of plan.beats || []) {
    if (beat.subject === "camera" || beat.subject === "environment") {
      report.skipped++;
      report.beats.push({ subject: beat.subject, at: beat.at, status: "not-character-adapter" });
      continue;
    }
    const character = byId.get(beat.subject);
    if (!character) throw new Error("Animation direction references missing character: " + beat.subject);
    if (character.engine === "raster-rig") {
      const status = rasterRigBeat(character, beat);
      if (status === "held-no-op") report.skipped++; else if (status === "preserved-authored-rig-track") report.preserved++; else report.generated++;
      report.beats.push({ subject: beat.subject, at: beat.at, status, action: beat.action, spacing: beat.spacing });
      continue;
    }
    if (character.engine !== "line-art") throw new Error("Director beat for " + character.id + " needs a compatible animation adapter; supported engines are line-art and raster-rig.");
    const existing = character.actions.find(action => {
      const start = Number(action.start ?? 0), end = start + Number(action.duration ?? 0.6);
      return Number(beat.at) < end && start < Number(beat.at) + Number(beat.duration);
    });
    if (existing) {
      report.preserved++;
      report.beats.push({ subject: beat.subject, at: beat.at, status: "preserved-authored-action", action: existing.type });
      continue;
    }
    if (beat.action === "move") {
      const [blendIn, blendOut] = BLENDS[beat.spacing] || BLENDS.even;
      character.gaitWindows = [...(character.gaitWindows || []), {
        type: "walk",
        start: Number(beat.at),
        duration: Number(beat.duration),
        blendIn: Math.min(blendIn, Number(beat.duration) / 2),
        blendOut: Math.min(blendOut, Number(beat.duration) / 2)
      }];
      report.generated++;
      report.beats.push({ subject: beat.subject, at: beat.at, status: "compiled-gait-window", action: "walk", spacing: beat.spacing });
      continue;
    }
    let type = DIRECTED_ACTIONS[beat.action];
    if (beat.action === "react") {
      const pose = String(beat.keyPose || "").toLowerCase();
      type = /wave|greet|raised hand/.test(pose) ? "wave" : /turn|face|look toward/.test(pose) ? "turn" : /point|reach|indicat/.test(pose) ? "point" : "explain";
    }
    if (!type) throw new Error("No Line Art pose mapping for director action: " + beat.action);
    const [blendIn, blendOut] = BLENDS[beat.spacing] || BLENDS.even;
    character.actions.push({
      type,
      start: Number(beat.at),
      duration: Number(beat.duration),
      blendIn: Math.min(blendIn, Number(beat.duration) / 2),
      blendOut: Math.min(blendOut, Number(beat.duration) / 2)
    });
    report.generated++;
    report.beats.push({ subject: beat.subject, at: beat.at, status: "compiled", action: type, keyPose: beat.keyPose, spacing: beat.spacing });
  }
  return { scene: { ...scene, characters }, report };
}

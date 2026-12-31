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

/**
 * Compile director beats into real Line Art pose actions.
 * Existing hand-authored actions win when they occupy the same time window.
 */
export function applyAnimationDirection(scene) {
  const plan = scene.animationDirection;
  if (!plan) return { scene, report: { sceneId: scene.id, generated: 0, preserved: 0, skipped: 0, beats: [] } };
  const characters = (scene.characters || []).map(character => ({ ...character, actions: [...(character.actions || [])] }));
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
    if (character.engine !== "line-art") {
      throw new Error("Director beat for " + character.id + " needs a compatible animation adapter; current automatic beat adapter supports engine=line-art only.");
    }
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

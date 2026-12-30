import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const ACTIONS = new Set(["anticipate", "move", "hold", "settle", "react", "reveal", "transfer", "follow-through"]);
const SPACING = new Set(["even", "ease-in", "ease-out", "ease-in-out", "snappy", "held"]);
const RELATIONSHIPS = new Set(["locked", "camera-led", "subject-led", "independent"]);
const LAYERS = new Set(["camera-only", "character-layer", "environment-layer", "multi-layer"]);

export function validateAnimationDirection(manifest) {
  if (!Array.isArray(manifest?.scenes) || !manifest.scenes.length) throw new Error("Animation direction needs at least one scene.");
  const errors = [];
  const records = [];
  for (const scene of manifest.scenes) {
    const plan = scene.animationDirection;
    if (!plan) continue;
    const duration = Number(scene.duration);
    const characterIds = new Set((scene.characters || []).map((character, index) => character.id || scene.id + "-character-" + (index + 1)));
    if (!String(plan.attention || "").trim()) errors.push(scene.id + ": animationDirection.attention is required.");
    if (!RELATIONSHIPS.has(plan.cameraRelationship)) errors.push(scene.id + ": cameraRelationship must be locked, camera-led, subject-led or independent.");
    if (!LAYERS.has(plan.motionLayer)) errors.push(scene.id + ": motionLayer must identify the actual animated layer.");
    if (!Array.isArray(plan.beats) || !plan.beats.length) errors.push(scene.id + ": at least one directed beat is required.");
    const beats = Array.isArray(plan.beats) ? plan.beats : [];
    for (const [index, beat] of beats.entries()) {
      const label = scene.id + " beat " + (index + 1);
      const at = Number(beat.at), span = Number(beat.duration);
      if (!Number.isFinite(at) || at < 0 || !Number.isFinite(span) || span <= 0 || at + span > duration + 0.001)
        errors.push(label + ": beat timing must fit inside the scene.");
      if (!ACTIONS.has(beat.action)) errors.push(label + ": unsupported action.");
      if (!SPACING.has(beat.spacing)) errors.push(label + ": unsupported spacing.");
      if (!String(beat.keyPose || "").trim()) errors.push(label + ": keyPose must describe a visible pose or state.");
      if (!String(beat.reason || "").trim()) errors.push(label + ": reason is required.");
      if (beat.subject !== "camera" && beat.subject !== "environment" && !characterIds.has(beat.subject))
        errors.push(label + ": subject must be camera, environment or a character present in this scene.");
      if (beat.subject !== "camera" && beat.subject !== "environment" && !characterIds.has(beat.subject))
        continue;
      if (beat.subject !== "camera" && beat.subject !== "environment" && plan.motionLayer === "camera-only")
        errors.push(label + ": character beat conflicts with camera-only motionLayer.");
      if (beat.subject === "environment" && !["environment-layer", "multi-layer"].includes(plan.motionLayer))
        errors.push(label + ": environment beat needs environment-layer or multi-layer motion.");
    }
    records.push({
      sceneId: scene.id,
      duration,
      attention: plan.attention,
      cameraRelationship: plan.cameraRelationship,
      motionLayer: plan.motionLayer,
      beatCount: beats.length,
      beats: beats.map(beat => ({
        at: Number(beat.at), duration: Number(beat.duration), subject: beat.subject,
        action: beat.action, keyPose: beat.keyPose, spacing: beat.spacing, reason: beat.reason
      }))
    });
  }
  if (errors.length) throw new Error("Animation direction rejected:\n- " + errors.join("\n- "));
  return {
    engine: "hyper-ts-animation-direction",
    methodology: "Diko-inspired original adaptation",
    sceneCount: manifest.scenes.length,
    directedSceneCount: records.length,
    beatCount: records.reduce((sum, scene) => sum + scene.beatCount, 0),
    scenes: records
  };
}

if (process.argv[1] && import.meta.url === new URL("file://" + path.resolve(process.argv[1])).href) {
  const file = path.resolve(process.env.STORY_FILE || "story.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  const report = validateAnimationDirection(manifest);
  const output = path.resolve(process.env.ANIMATION_DIRECTION_REPORT || "artifacts/animation-direction-report.json");
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + "\n");
  console.log("Animation direction validated: " + report.directedSceneCount + "/" + report.sceneCount + " scenes, " + report.beatCount + " directed beats.");
}

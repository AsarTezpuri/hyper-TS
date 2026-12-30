import { readFile } from "node:fs/promises";
import path from "node:path";

const allowed = new Set(["slow-zoom-in","slow-zoom-out","fast-zoom-in","fast-zoom-out","pan-left","pan-right","pan-up","pan-down","slow-pan-left","slow-pan-right","slow-pan-up","slow-pan-down","push-in","pull-out","static"]);
export function validateCameraPlan(manifest) {
  if (!Array.isArray(manifest?.scenes) || !manifest.scenes.length) throw new Error("Camera plan needs at least one scene.");
  const errors = [];
  for (const scene of manifest.scenes) {
    if (!scene.image) continue;
    const camera = scene.camera;
    if (!camera || typeof camera !== "object") {
      errors.push(scene.id + ": image-backed scene has no authored camera direction.");
      continue;
    }
    const duration = Number(scene.duration);
    const intensity = Number(camera.intensity ?? 1.08);
    const focusX = Number(camera.focusX ?? 0.5), focusY = Number(camera.focusY ?? 0.5);
    const moveDuration = Number(camera.moveDuration ?? duration);
    const flicker = Number(camera.flickerStrength ?? 0);
    const panAmount = Number(camera.panAmount ?? 2.4);
    if (!allowed.has(camera.move)) errors.push(scene.id + ": unsupported camera move.");
    if (!(intensity >= 1 && intensity <= 1.3)) errors.push(scene.id + ": intensity must be 1.00–1.30.");
    if (!(focusX >= 0 && focusX <= 1 && focusY >= 0 && focusY <= 1)) errors.push(scene.id + ": focal point must be normalized 0–1.");
    if (!(moveDuration > 0 && moveDuration <= duration)) errors.push(scene.id + ": move duration must fit inside the scene.");
    if (!(flicker >= 0 && flicker <= 0.12)) errors.push(scene.id + ": flicker strength must be 0–0.12.");
    if (!(panAmount >= 0 && panAmount <= 3.5)) errors.push(scene.id + ": pan amount must be 0–3.5.");
    if (!String(camera.reason || "").trim()) errors.push(scene.id + ": camera direction needs a visual rationale.");
  }
  if (errors.length) throw new Error("Image camera plan rejected:\n- " + errors.join("\n- "));
  return { imageSceneCount: manifest.scenes.filter(scene => Boolean(scene.image)).length, directedSceneCount: manifest.scenes.filter(scene => Boolean(scene.image && scene.camera)).length };
}
if (process.argv[1] && import.meta.url === new URL("file://" + path.resolve(process.argv[1])).href) {
  const file = path.resolve(process.env.STORY_FILE || "story.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  const result = validateCameraPlan(manifest);
  console.log("Camera plan validated: " + result.directedSceneCount + "/" + result.imageSceneCount + " image-backed scenes.");
}

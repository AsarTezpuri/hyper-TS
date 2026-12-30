import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cameraFor, applyCameraTimeline } from "./camera-direction-core.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const storyPath = path.resolve(repo, process.env.STORY_FILE || "story.json");
const manifest = JSON.parse(await readFile(storyPath, "utf8"));

if (!Array.isArray(manifest.scenes) || !manifest.scenes.length) throw new Error("Story manifest has no scenes.");
const report = [];
for (const scene of manifest.scenes) {
  const file = path.join(repo, "render-project", "compositions", scene.id + ".html");
  let html = await readFile(file, "utf8");
  const camera = cameraFor(scene);
  html = applyCameraTimeline(html, scene.id, camera);
  await writeFile(file, html);
  report.push({ sceneId: scene.id, move: camera.move, speed: camera.speed, intensity: Number(scene.camera?.intensity ?? camera.toScale), panAmount: camera.panAmount, focusX: camera.focusX, focusY: camera.focusY, transformOrigin: camera.transformOrigin, moveDuration: camera.moveDuration, flickerStrength: camera.flickerStrength, director: scene.camera?.director || null, reason: scene.camera?.reason || null, sceneDuration: camera.duration });
  console.log(scene.id + ": " + camera.move + " (" + camera.speed + ", " + camera.moveDuration.toFixed(2) + "s)");
}
const artifacts = path.join(repo, "artifacts");
await mkdir(artifacts, { recursive: true });
await writeFile(path.join(artifacts, "camera-direction-report.json"), JSON.stringify({ scenes: report }, null, 2) + "\n");

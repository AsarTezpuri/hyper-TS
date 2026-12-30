import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cameraFor } from "./camera-direction-core.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const storyPath = path.resolve(repo, process.env.STORY_FILE || "story.json");
const manifest = JSON.parse(await readFile(storyPath, "utf8"));

if (!Array.isArray(manifest.scenes) || !manifest.scenes.length) throw new Error("Story manifest has no scenes.");
const report = [];
for (const scene of manifest.scenes) {
  const file = path.join(repo, "render-project", "compositions", scene.id + ".html");
  let html = await readFile(file, "utf8");
  const camera = cameraFor(scene);
  const line = 'tl.fromTo("#' + scene.id + '-world",{scale:' + camera.fromScale + ',x:"' + camera.fromX + '%",y:"' + camera.fromY + '%"},{scale:' + camera.toScale + ',x:"' + camera.toX + '%",y:"' + camera.toY + '%",duration:' + camera.moveDuration + ',ease:"' + camera.ease + '"},0);';
  const pattern = new RegExp('tl\\.fromTo\\("#' + scene.id + '-world".*?\\);');
  if (!pattern.test(html)) throw new Error("Could not locate generated shared scene camera timeline for " + scene.id);
  html = html.replace(pattern, line);
  await writeFile(file, html);
  report.push({ sceneId: scene.id, move: camera.move, speed: camera.speed, moveDuration: camera.moveDuration, sceneDuration: camera.duration });
  console.log(scene.id + ": " + camera.move + " (" + camera.speed + ", " + camera.moveDuration.toFixed(2) + "s)");
}
const artifacts = path.join(repo, "artifacts");
await mkdir(artifacts, { recursive: true });
await writeFile(path.join(artifacts, "camera-direction-report.json"), JSON.stringify({ scenes: report }, null, 2) + "\n");

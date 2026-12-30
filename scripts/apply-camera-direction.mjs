import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const storyPath = path.resolve(repo, process.env.STORY_FILE || "story.json");
const manifest = JSON.parse(await readFile(storyPath, "utf8"));

export function inferCamera(scene) {
  const text = [scene.title, scene.subtitle, scene.description, scene.visualDescription, scene.action, scene.mood]
    .filter(Boolean).join(" ").toLowerCase();
  if (/panic|shock|surprise|sudden|danger|impact|wakes|urgent|fear|realiz|discover/.test(text))
    return { move: "fast-zoom-in", intensity: 1.17, speed: "fast" };
  if (/run|running|chase|races ahead|moving|journey|walk|travel|progress|approach/.test(text))
    return { move: "pan-right", intensity: 1.12, speed: "slow" };
  if (/lesson|memory|reflect|goodbye|ending|peace|calm|steady|quiet|rest|sleep/.test(text))
    return { move: "slow-zoom-out", intensity: 1.07, speed: "slow" };
  if (/challenge|argument|confront|face|meeting|dialogue|conversation|decision/.test(text))
    return { move: "slow-zoom-in", intensity: 1.12, speed: "slow" };
  const legacy = scene.camera;
  if (legacy === "left" || legacy === "right")
    return { move: legacy === "left" ? "pan-left" : "pan-right", intensity: 1.12, speed: "slow" };
  return { move: "slow-zoom-in", intensity: 1.08, speed: "slow" };
}

export function cameraFor(scene) {
  const inferred = inferCamera(scene);
  const authored = typeof scene.camera === "object" && scene.camera ? scene.camera : {};
  const move = authored.move || scene.cameraMove || inferred.move;
  const speed = authored.speed || inferred.speed || (/^fast-/.test(move) ? "fast" : "slow");
  const duration = Number(scene.duration);
  const allowed = new Set(["slow-zoom-in", "slow-zoom-out", "fast-zoom-in", "fast-zoom-out", "pan-left", "pan-right", "pan-up", "pan-down", "push-in", "pull-out", "static"]);
  if (!allowed.has(move)) throw new Error("Unsupported camera move in " + scene.id + ": " + move);
  if (!["fast", "slow"].includes(speed)) throw new Error("Camera speed must be fast or slow in " + scene.id);
  const intensity = Number(authored.intensity ?? inferred.intensity);
  if (!(intensity >= 1 && intensity <= 1.3)) throw new Error("Camera intensity must be between 1 and 1.3 in " + scene.id);
  const x = Number(authored.x ?? 0), y = Number(authored.y ?? 0);
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 2 || Math.abs(y) > 2)
    throw new Error("Camera base offsets must be between -2 and 2 in " + scene.id);
  const moveDuration = Number(authored.moveDuration ?? (speed === "fast" ? Math.min(1.15, duration * 0.22) : duration));
  if (!(moveDuration > 0 && moveDuration <= duration)) throw new Error("Camera moveDuration must fit inside scene " + scene.id);
  const ease = authored.ease || (speed === "fast" ? "power3.out" : "sine.inOut");
  let fromScale = 1.02, toScale = 1.02, fromX = x, toX = x, fromY = y, toY = y;
  if (move === "slow-zoom-in" || move === "push-in" || move === "fast-zoom-in") { fromScale = 1; toScale = intensity; }
  if (move === "slow-zoom-out" || move === "pull-out" || move === "fast-zoom-out") { fromScale = intensity; toScale = 1.02; }
  if (move === "pan-left") { fromX = x + 1.8; toX = x - 1.8; }
  if (move === "pan-right") { fromX = x - 1.8; toX = x + 1.8; }
  if (move === "pan-up") { fromY = y + 1.8; toY = y - 1.8; }
  if (move === "pan-down") { fromY = y - 1.8; toY = y + 1.8; }
  if (move === "static") fromScale = toScale = 1.02;
  return { move, speed, duration, moveDuration, fromScale, toScale, fromX, toX, fromY, toY, ease };
}

if (!Array.isArray(manifest.scenes) || !manifest.scenes.length) throw new Error("Story manifest has no scenes.");
const report = [];
for (const scene of manifest.scenes) {
  const file = path.join(repo, "render-project", "compositions", scene.id + ".html");
  let html = await readFile(file, "utf8");
  const camera = cameraFor(scene);
  const line = 'tl.fromTo("#' + scene.id + '-bg",{scale:' + camera.fromScale + ',x:"' + camera.fromX + '%",y:"' + camera.fromY + '%"},{scale:' + camera.toScale + ',x:"' + camera.toX + '%",y:"' + camera.toY + '%",duration:' + camera.moveDuration + ',ease:"' + camera.ease + '"},0);';
  const pattern = new RegExp('tl\\.fromTo\\("#' + scene.id + '-bg".*?\\);');
  if (!pattern.test(html)) throw new Error("Could not locate generated background camera timeline for " + scene.id);
  html = html.replace(pattern, line);
  await writeFile(file, html);
  report.push({ sceneId: scene.id, move: camera.move, speed: camera.speed, moveDuration: camera.moveDuration, sceneDuration: camera.duration });
  console.log(scene.id + ": " + camera.move + " (" + camera.speed + ", " + camera.moveDuration.toFixed(2) + "s)");
}
const artifacts = path.join(repo, "artifacts");
await mkdir(artifacts, { recursive: true });
await writeFile(path.join(artifacts, "camera-direction-report.json"), JSON.stringify({ scenes: report }, null, 2) + "\n");

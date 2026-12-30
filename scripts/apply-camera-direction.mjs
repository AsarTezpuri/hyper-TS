import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const storyPath = path.resolve(repo, process.env.STORY_FILE || "story.json");
const manifest = JSON.parse(await readFile(storyPath, "utf8"));

function inferCamera(scene) {
  const text = [scene.title, scene.subtitle, scene.description, scene.visualDescription].filter(Boolean).join(" ").toLowerCase();
  if (/panic|shock|surprise|sudden|danger|impact|race begins|wakes|urgent|fear/.test(text)) {
    return { move: "fast-zoom-in", intensity: 1.17, direction: "center" };
  }
  if (/run|running|chase|races ahead|moving|journey|walk|travel|progress/.test(text)) {
    return { move: "pan-right", intensity: 1.12, direction: "right" };
  }
  if (/lesson|memory|reflect|goodbye|ending|peace|calm|steady|quiet|rest/.test(text)) {
    return { move: "slow-zoom-out", intensity: 1.07, direction: "center" };
  }
  if (/challenge|argument|confront|face|meeting|dialogue|conversation/.test(text)) {
    return { move: "slow-zoom-in", intensity: 1.12, direction: "center" };
  }
  const legacy = scene.camera;
  if (legacy === "left" || legacy === "right") {
    return { move: legacy === "left" ? "pan-left" : "pan-right", intensity: 1.12, direction: legacy };
  }
  return { move: "slow-zoom-in", intensity: 1.1, direction: "center" };
}

function cameraFor(scene) {
  const inferred = inferCamera(scene);
  const authored = typeof scene.camera === "object" && scene.camera ? scene.camera : {};
  const move = authored.move || scene.cameraMove || inferred.move;
  const speed = authored.speed || (/^fast-/.test(move) ? "fast" : "slow");
  const duration = Number(scene.duration);
  const intensity = Number(authored.intensity ?? inferred.intensity);
  const allowed = new Set(["slow-zoom-in", "slow-zoom-out", "fast-zoom-in", "fast-zoom-out", "pan-left", "pan-right", "pan-up", "pan-down", "push-in", "pull-out", "static"]);
  if (!allowed.has(move)) throw new Error("Unsupported camera move in " + scene.id + ": " + move);
  if (!(intensity >= 1 && intensity <= 1.3)) throw new Error("Camera intensity must be between 1 and 1.3 in " + scene.id);
  const x = Number(authored.x ?? 0);
  const y = Number(authored.y ?? 0);
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 8 || Math.abs(y) > 8) throw new Error("Camera pan offsets must be between -8 and 8 in " + scene.id);
  const fast = speed === "fast";
  const ease = fast ? "power2.inOut" : "sine.inOut";
  let fromScale = 1.02, toScale = 1.02, fromX = x, toX = x, fromY = y, toY = y;
  if (move === "slow-zoom-in" || move === "push-in" || move === "fast-zoom-in") { fromScale = 1; toScale = intensity; }
  if (move === "slow-zoom-out" || move === "pull-out" || move === "fast-zoom-out") { fromScale = intensity; toScale = 1; }
  if (move === "pan-left") { fromX = x + intensity * 1.8; toX = x - intensity * 1.8; }
  if (move === "pan-right") { fromX = x - intensity * 1.8; toX = x + intensity * 1.8; }
  if (move === "pan-up") { fromY = y + intensity * 1.8; toY = y - intensity * 1.8; }
  if (move === "pan-down") { fromY = y - intensity * 1.8; toY = y + intensity * 1.8; }
  if (move === "static") { fromScale = toScale = 1.02; }
  return { move, speed, duration, fromScale, toScale, fromX, toX, fromY, toY, ease };
}

for (const scene of manifest.scenes) {
  const file = path.join(repo, "render-project", "compositions", scene.id + ".html");
  let html = await readFile(file, "utf8");
  const camera = cameraFor(scene);
  const line = 'tl.fromTo("#' + scene.id + '-bg",{scale:' + camera.fromScale + ',x:"' + camera.fromX + '%",y:"' + camera.fromY + '%"},{scale:' + camera.toScale + ',x:"' + camera.toX + '%",y:"' + camera.toY + '%",duration:' + camera.duration + ',ease:"' + camera.ease + '"},0);';
  const pattern = new RegExp('tl\\.fromTo\\("#' + scene.id + '-bg".*?\\);');
  if (!pattern.test(html)) throw new Error("Could not locate camera timeline for " + scene.id);
  html = html.replace(pattern, line);
  await writeFile(file, html);
  console.log(scene.id + ": " + camera.move + " (" + camera.speed + ")");
}

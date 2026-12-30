import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const storyPath = path.resolve(repo, process.env.STORY_FILE || "story.json");
const manifest = JSON.parse(await readFile(storyPath, "utf8"));
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY is required for image-aware camera direction.");
if (!Array.isArray(manifest.scenes) || !manifest.scenes.length) throw new Error("Story manifest has no scenes.");

const locked = new Set((manifest.cameraDirection?.lockedSceneIds || manifest.scenes.slice(0, 2).map(s => s.id)));
const targets = manifest.scenes.filter(scene => scene.image && !locked.has(scene.id));
if (!targets.length) {
  console.log("All scene camera directions are explicitly locked; nothing to direct.");
  process.exit(0);
}
const mime = name => ({ ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".webp":"image/webp" }[path.extname(name).toLowerCase()]);
const allowedMoves = new Set(["slow-zoom-in","slow-zoom-out","fast-zoom-in","fast-zoom-out","pan-left","pan-right","pan-up","pan-down","static"]);
const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";
const recommendations = [];

for (let offset = 0; offset < targets.length; offset += 3) {
  const batch = targets.slice(offset, offset + 3);
  const parts = [{
    text: [
      "You are a senior film editor and visual cinematographer. Inspect each attached story illustration itself, not just its description.",
      "For each image choose one restrained, composition-aware camera move. Detect whether it is already a close-up: do not zoom further into a close-up unless there is a clear reason. Wide shots may receive a purposeful push-in or pan toward the main subject/action. Use static when movement would crop important content or add no value.",
      "Set focusX/focusY to the visual focal subject in normalized 0..1 coordinates. Avoid placing faces, hands, axes or story-critical objects outside the frame. Avoid arbitrary alternating moves.",
      "Intensity must be between 1.00 and 1.16. Use 1.00-1.04 for close-ups or delicate detail, 1.05-1.10 for medium shots, and at most 1.16 for wide shots needing emphasis. Prefer slow moves; use fast only for a clearly sudden impact or reveal. Use moveDuration between 0.7 and the scene duration.",
      "Flicker is a separate subtle atmospheric light pulse, not camera shake. Set flickerStrength between 0 and 0.12 and only above zero if the image visibly contains magical glow, fire, sparks or shimmering light. Never flicker faces or the whole image for ordinary scenes. Use 0 for normal scenes.",
      "Return only valid JSON with shape {"scenes":[{"sceneId":"...","move":"...","speed":"slow|fast","intensity":1.06,"focusX":0.5,"focusY":0.5,"moveDuration":5.6,"panAmount":2.4,"flickerStrength":0.0,"flickerColor":"#f5c76b","reason":"short visual explanation"}]}. No markdown.",
      "Only use these moves: " + [...allowedMoves].join(", "),
      "SCENES: " + JSON.stringify(batch.map(s => ({sceneId:s.id,duration:Number(s.duration),title:s.title||"",description:s.description||s.visualDescription||s.subtitle||""})))
    ].join("\n")
  }];
  for (const scene of batch) {
    const source = path.resolve(repo, scene.image);
    const rel = path.relative(repo, source);
    if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Scene image must stay inside repository: " + scene.image);
    const bytes = await readFile(source);
    const type = mime(source);
    if (!type) throw new Error("Unsupported image type for camera director: " + source);
    parts.push({ text: "IMAGE FOR SCENE " + scene.id + " (" + path.basename(source) + ")" });
    parts.push({ inlineData: { mimeType: type, data: bytes.toString("base64") } });
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ contents:[{role:"user",parts}], generationConfig:{responseMimeType:"application/json",temperature:0.15} })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("Gemini visual camera direction failed: HTTP " + response.status + " " + JSON.stringify(payload).slice(0,1400));
  const raw = payload.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new Error("Camera director returned invalid JSON: " + raw.slice(0,1000)); }
  recommendations.push(...(parsed.scenes || []));
}

const byId = new Map(recommendations.map(item => [item.sceneId,item]));
const report = [];
for (const scene of targets) {
  const result = byId.get(scene.id);
  if (!result) throw new Error("AI camera director omitted scene " + scene.id);
  if (!allowedMoves.has(result.move) || !["slow","fast"].includes(result.speed)) throw new Error("AI camera director returned an unsupported move for " + scene.id);
  const intensity = Number(result.intensity), focusX = Number(result.focusX), focusY = Number(result.focusY);
  const moveDuration = Number(result.moveDuration), panAmount = Number(result.panAmount ?? 2.4), flickerStrength = Number(result.flickerStrength ?? 0);
  if (!(intensity >= 1 && intensity <= 1.16) || !(focusX >= 0 && focusX <= 1) || !(focusY >= 0 && focusY <= 1) ||
      !(moveDuration > 0 && moveDuration <= Number(scene.duration)) || !(panAmount >= 0 && panAmount <= 3.5) || !(flickerStrength >= 0 && flickerStrength <= 0.12)) {
    throw new Error("AI camera director returned out-of-range values for " + scene.id);
  }
  scene.camera = {
    ...(scene.camera || {}),
    move: result.move, speed: result.speed, intensity, focusX, focusY, moveDuration, panAmount,
    flickerStrength, flickerColor: /^#[0-9a-f]{6}$/i.test(result.flickerColor || "") ? result.flickerColor : (scene.accent || "#f5c76b"),
    director: "gemini-2.5-flash", reason: String(result.reason || "").slice(0,240)
  };
  report.push({sceneId:scene.id,image:scene.image,...scene.camera});
}
manifest.cameraDirection = {
  ...(manifest.cameraDirection || {}),
  engine: "gemini-2.5-flash-vision",
  lockedSceneIds: [...locked],
  analyzedSceneCount: report.length
};
await writeFile(storyPath, JSON.stringify(manifest,null,2) + "\n");
const reportPath = path.join(repo,"artifacts","ai-visual-direction.json");
await import("node:fs/promises").then(fs => fs.mkdir(path.dirname(reportPath),{recursive:true}));
await writeFile(reportPath,JSON.stringify({engine:"gemini-2.5-flash-vision",lockedSceneIds:[...locked],scenes:report},null,2)+"\n");
console.log("AI visual director analyzed " + report.length + " images; preserved locked scenes: " + [...locked].join(", "));

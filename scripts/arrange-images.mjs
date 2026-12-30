import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const storyPath = path.resolve(repo, process.env.STORY_FILE || "story.json");
const manifest = JSON.parse(await readFile(storyPath, "utf8"));
const inbox = path.join(repo, "assets", "inbox");
const entries = await readdir(inbox, { withFileTypes: true }).catch(() => []);
const files = entries.filter(e => e.isFile() && /\.(png|jpe?g|webp)$/i.test(e.name)).map(e => e.name).sort();
if (!files.length) {
  console.log("No unordered images in assets/inbox; retaining explicit scene image assignments.");
  process.exit(0);
}
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY is required to arrange scene images.");
const mime = name => ({ ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".webp":"image/webp" }[path.extname(name).toLowerCase()]);
const imageParts = [];
for (const name of files) {
  const data = await readFile(path.join(inbox, name));
  imageParts.push({ text: "IMAGE FILE: " + name });
  imageParts.push({ inlineData: { mimeType: mime(name), data: data.toString("base64") } });
}
const sceneBrief = manifest.scenes.map((s, i) => ({
  sceneIndex: i, sceneId: s.id, title: s.title || "", subtitle: s.subtitle || "",
  description: s.description || s.visualDescription || ""
}));
const prompt = [
  "You are arranging a shuffled set of story illustrations into the correct narrative order.",
  "Match each image to the single most suitable scene using visual content, not filename order.",
  "Return ONLY valid JSON: {\"assignments\":[{\"sceneId\":\"...\",\"image\":\"filename\"}],\"unmatched\":[]}.",
  "Use each image at most once. Do not invent filenames. If an image is ambiguous, still choose the strongest match and explain briefly in unmatched.",
  "STORY SCENES: " + JSON.stringify(sceneBrief),
  "AVAILABLE IMAGE FILES: " + JSON.stringify(files)
].join("\n");
const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";
const response = await fetch(endpoint, {
  method: "POST",
  headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
  body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }, ...imageParts] }], generationConfig: { responseMimeType: "application/json", temperature: 0.1 } })
});
const payload = await response.json().catch(() => ({}));
if (!response.ok) throw new Error("Gemini image arrangement failed: HTTP " + response.status + " " + JSON.stringify(payload).slice(0, 1600));
const raw = payload.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
let result;
try { result = JSON.parse(raw); } catch { throw new Error("Gemini returned invalid image-order JSON: " + raw.slice(0, 1200)); }
const byId = new Map((result.assignments || []).map(a => [a.sceneId, a.image]));
const known = new Set(files);
for (const scene of manifest.scenes) {
  const name = byId.get(scene.id);
  if (name && known.has(name)) scene.image = path.posix.join("assets", "inbox", name);
}
await writeFile(storyPath, JSON.stringify(manifest, null, 2) + "\n");
console.log("Arranged " + (result.assignments || []).length + " images against " + manifest.scenes.length + " story scenes.");
if (result.unmatched?.length) console.log("Unmatched notes: " + JSON.stringify(result.unmatched));

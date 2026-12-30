import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const storyPath = path.resolve(repo, process.env.STORY_FILE || "story.json");
const manifest = JSON.parse(await readFile(storyPath, "utf8"));
const dialogues = manifest.audio?.dialogues || [];
if (!dialogues.length) {
  console.log("No dialogue lines; voice direction analysis skipped.");
  process.exit(0);
}
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY is missing.");
const model = process.env.GEMINI_TEXT_MODEL || "gemini-2.5-flash";
const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";
const scenes = manifest.scenes || [];
let sceneCursor = 0;
const sceneContext = scenes.map(scene => {
  const start = sceneCursor;
  sceneCursor += Number(scene.duration || 0);
  return { id: scene.id, start, end: sceneCursor, title: scene.title || "", subtitle: scene.subtitle || "", description: scene.description || "", mood: scene.mood || "" };
});
const input = {
  story: {
    title: manifest.project?.title || "",
    genre: manifest.genre || manifest.project?.genre || "",
    synopsis: manifest.synopsis || manifest.story || manifest.description || "",
    overallTone: manifest.tone || manifest.mood || ""
  },
  scenes: sceneContext,
  characters: Object.entries(manifest.audio?.speakers || {}).map(([name, value]) => ({
    name, baselineVoiceStyle: value?.style || "", voice: value?.voice || ""
  })),
  dialogue: dialogues.map(line => ({ id: line.id, speaker: line.speaker, exactText: line.text, start: Number(line.start) }))
};
const prompt = `You are a professional film voice director. Analyze the complete story, scene context, character identity and each dialogue's intent. Return ONLY valid JSON with this exact shape:
{"directions":[{"id":"existing dialogue id","emotion":"one concise emotion","intensity":"subtle|moderate|strong","delivery":"specific acting direction","pace":"slow|measured|natural|brisk|rapid","pitch":"lower|slightly lower|natural|slightly higher|higher","style":"one concise natural-language Gemini TTS style instruction","expression":""}]}
Rules:
- Create a distinct, contextually justified direction for every supplied dialogue id.
- Consider what happened before and after the line, not just emotional keywords in its wording.
- Keep each character recognizably consistent with their baseline voice identity, but allow believable emotional change.
- Distinguish sustained delivery (style) from momentary vocal events (expression).
- expression must be exactly one of "", "<short pause>", "<long pause>", "<sigh>", "<gasp>", "<laugh>", "<chuckle>", "<giggle>", "<breath>", "<cough>", "<yawn>". Use sparingly and only when clearly justified; never add sound effects or spoken words.
- Do not add, remove, rewrite, translate or punctuate dialogue. Do not include the dialogue text in the output.
- Avoid melodramatic overacting; match intensity to the story and character.
- style should be directly usable as a concise Gemini TTS instruction, including emotional quality, vocal energy, pacing and delivery.
- Return one and only one direction per input dialogue id. No markdown fences or extra keys.

STORY INPUT:
${JSON.stringify(input)}`;
const response = await fetch(endpoint, {
  method: "POST",
  headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
  body: JSON.stringify({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: {
      type: "OBJECT", properties: { directions: { type: "ARRAY", items: { type: "OBJECT", properties: {
        id: { type: "STRING" }, emotion: { type: "STRING" }, intensity: { type: "STRING" },
        delivery: { type: "STRING" }, pace: { type: "STRING" }, pitch: { type: "STRING" },
        style: { type: "STRING" }, expression: { type: "STRING" }
      }, required: ["id","emotion","intensity","delivery","pace","pitch","style","expression"] } } },
      required: ["directions"]
    } }
  })
});
const payload = await response.json().catch(() => ({}));
if (!response.ok) throw new Error("Gemini voice-direction analysis failed (" + response.status + "): " + JSON.stringify(payload).slice(0, 1800));
const raw = payload.candidates?.[0]?.content?.parts?.find(part => part.text)?.text;
if (!raw) throw new Error("Gemini returned no voice-direction JSON.");
const result = JSON.parse(raw);
const allowed = new Set(["", "<short pause>", "<long pause>", "<sigh>", "<gasp>", "<laugh>", "<chuckle>", "<giggle>", "<breath>", "<cough>", "<yawn>"]);
const byId = new Map((result.directions || []).map(item => [item.id, item]));
if (byId.size !== dialogues.length) throw new Error("Voice director returned " + byId.size + " directions for " + dialogues.length + " dialogue lines.");
for (const line of dialogues) {
  const direction = byId.get(line.id);
  if (!direction || !direction.style?.trim() || !allowed.has(direction.expression || "")) {
    throw new Error("Invalid or missing voice direction for dialogue " + line.id + ".");
  }
  // Explicit creator-authored style/expression always wins; auto direction fills the defaults.
  line.autoDirection = {
    emotion: direction.emotion, intensity: direction.intensity, delivery: direction.delivery,
    pace: direction.pace, pitch: direction.pitch, style: direction.style,
    expression: direction.expression || ""
  };
  if (!line.style) line.style = direction.style;
  if (!line.expression && direction.expression) line.expression = direction.expression;
}
await writeFile(storyPath, JSON.stringify(manifest, null, 2) + "\n");
const reportPath = path.join(repo, "artifacts", "voice-direction-report.json");
await import("node:fs/promises").then(fs => fs.mkdir(path.dirname(reportPath), { recursive: true }));
await writeFile(reportPath, JSON.stringify({ model, story: input.story.title, directions: dialogues.map(line => ({ id: line.id, speaker: line.speaker, ...line.autoDirection, manuallyOverriddenStyle: Boolean(line.style && line.style !== line.autoDirection.style), manuallyOverriddenExpression: Boolean(line.expression && line.expression !== line.autoDirection.expression) })) }, null, 2) + "\n");
console.log("Story-aware voice direction generated for " + dialogues.length + " dialogue lines using " + model + ".");

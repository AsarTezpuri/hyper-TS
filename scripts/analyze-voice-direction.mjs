import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attachSceneContext, mapVoiceDirections } from "./voice-direction.mjs";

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
const sceneContext = scenes.map(scene => ({
  id: scene.id, duration: Number(scene.duration || 0), title: scene.title || "",
  subtitle: scene.subtitle || "", description: scene.description || "", mood: scene.mood || "",
  action: scene.action || "", visualContext: scene.visualContext || ""
}));
const input = {
  story: {
    title: manifest.project?.title || "",
    genre: manifest.genre || manifest.project?.genre || "",
    synopsis: manifest.synopsis || manifest.story || manifest.description || "",
    overallTone: manifest.tone || manifest.mood || "",
    themes: manifest.themes || []
  },
  scenes: sceneContext,
  characters: Object.entries(manifest.audio?.speakers || {}).map(([name, value]) => ({
    name, baselineVoiceStyle: value?.style || "", voice: value?.voice || "",
    personality: value?.personality || "", characterArc: value?.arc || ""
  })),
  dialogue: attachSceneContext(dialogues, scenes)
};
const prompt = `Act as a senior film voice director. Analyze the whole story before directing individual lines. Return ONLY JSON:
{"directions":[{"id":"existing id","emotion":"concise emotion","intensity":"subtle|moderate|strong","delivery":"specific acting direction","pace":"slow|measured|natural|brisk|rapid","pitch":"lower|slightly lower|natural|slightly higher|higher","style":"concise Gemini TTS style instruction","expression":""}]}
Direction rules:
- Produce exactly one direction for every dialogue ID; IDs must match exactly.
- Use each line's timestamp-matched scene, its visual/action context, the story arc, earlier and later dialogue, relationships and character profile. Do not classify from keywords alone.
- Keep each character's vocal identity stable while allowing credible emotional change and intensity progression.
- Make neighbouring turns feel like a continuous performance; account for the emotional state left by the previous line.
- Style describes sustained delivery across the whole line. Expression is only a momentary vocal event and should usually be empty.
- expression must be exactly "", "<short pause>", "<long pause>", "<sigh>", "<gasp>", "<laugh>", "<chuckle>", "<giggle>", "<breath>", "<cough>" or "<yawn>".
- Never invent spoken words, sound effects, plot facts, or actions absent from the story.
- Never rewrite, translate, shorten, expand or punctuate the supplied dialogue. The text is context only and must not be returned.
- Avoid exaggerated theatre acting. Make choices specific, playable and natural for TTS.
- The style field must contain a usable instruction, not a label such as "sad".
- Return no markdown, commentary or extra keys.
STORY INPUT:
${JSON.stringify(input)}`;
const response = await fetch(endpoint, {
  method: "POST",
  headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
  body: JSON.stringify({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          directions: { type: "ARRAY", items: { type: "OBJECT", properties: {
            id: { type: "STRING" }, emotion: { type: "STRING" }, intensity: { type: "STRING" },
            delivery: { type: "STRING" }, pace: { type: "STRING" }, pitch: { type: "STRING" },
            style: { type: "STRING" }, expression: { type: "STRING" }
          }, required: ["id","emotion","intensity","delivery","pace","pitch","style","expression"] } }
        },
        required: ["directions"]
      }
    }
  })
});
const payload = await response.json().catch(() => ({}));
if (!response.ok) throw new Error("Gemini voice-direction analysis failed (" + response.status + "): " + JSON.stringify(payload).slice(0, 1800));
const raw = payload.candidates?.[0]?.content?.parts?.find(part => part.text)?.text;
if (!raw) throw new Error("Gemini returned no voice-direction JSON.");
const result = JSON.parse(raw);
const byId = mapVoiceDirections(dialogues, result.directions);
for (const line of dialogues) {
  const direction = byId.get(line.id);
  line.autoDirection = {
    emotion: direction.emotion, intensity: direction.intensity, delivery: direction.delivery,
    pace: direction.pace, pitch: direction.pitch, style: direction.style.trim(),
    expression: direction.expression || ""
  };
}
await writeFile(storyPath, JSON.stringify(manifest, null, 2) + "\n");
const reportPath = path.join(repo, "artifacts", "voice-direction-report.json");
await mkdir(path.dirname(reportPath), { recursive: true });
await writeFile(reportPath, JSON.stringify({
  model, story: input.story.title,
  directions: dialogues.map(line => ({
    id: line.id, speaker: line.speaker, ...line.autoDirection,
    manuallyOverriddenStyle: line.styleMode === "manual",
    manuallyOverriddenExpression: line.expressionMode === "manual"
  }))
}, null, 2) + "\n");
console.log("Story-aware voice direction generated for " + dialogues.length + " dialogue lines using " + model + ".");

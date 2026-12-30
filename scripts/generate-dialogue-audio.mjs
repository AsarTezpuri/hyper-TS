import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const storyFile = path.resolve(repo, process.env.STORY_FILE || "story.json");
const manifest = JSON.parse(await readFile(storyFile, "utf8"));
const lines = manifest.audio?.dialogues || [];
if (!lines.length) {
  console.log("No character dialogue entries; skipping Gemini TTS.");
  process.exit(0);
}
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY is missing. Add it to GitHub Actions Secrets.");
const speakers = manifest.audio?.speakers || {};
const model = process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";
const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";
const outDir = path.join(repo, "assets", "audio");
await mkdir(outDir, { recursive: true });

for (const [index, line] of lines.entries()) {
  if (!/^[a-z0-9-]+$/.test(line.id || "") || !line.speaker || !line.text || !Number.isFinite(Number(line.start))) {
    throw new Error("Dialogue " + index + " needs id, speaker, exact text and numeric start.");
  }
  const speakerConfig = speakers[line.speaker];
  const voice = line.voice || (typeof speakerConfig === "string" ? speakerConfig : speakerConfig?.voice);
  if (typeof voice !== "string" || !voice.trim()) throw new Error("No valid Gemini voice name configured for speaker " + line.speaker + ".");
  // Sustained delivery is configured per dialogue; expression is an optional
  // point-in-time vocal cue and never changes the supplied spoken words.
  const allowedExpressions = new Set(["<short pause>", "<long pause>", "<sigh>", "<gasp>", "<laugh>", "<chuckle>", "<giggle>", "<breath>", "<cough>", "<yawn>"]);
  const expression = line.expressionMode === "manual" ? (line.expression || "") : (line.autoDirection?.expression || "");
  if (expression && !allowedExpressions.has(expression)) {
    throw new Error("Unsupported expression tag for " + line.id + ": " + expression);
  }
  const transcript = expression ? expression + " " + line.text : line.text;
  const style = line.styleMode === "manual" ? (line.style || (typeof speakerConfig === "object" ? speakerConfig?.style : "") || "natural, expressive character dialogue") : (line.autoDirection?.style || (typeof speakerConfig === "object" ? speakerConfig?.style : "") || "natural, expressive character dialogue");
  const body = {
    contents: [{
      role: "user",
      parts: [{
        text: transcript,
        speechMetadata: { style }
      }]
    }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { voice } }
    }
  };
  let audio = null, lastError = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const payload = await response.json().catch(() => ({}));
    if (response.ok) {
      audio = payload.candidates?.[0]?.content?.parts?.find(part => part.inlineData?.data)?.inlineData?.data || null;
      if (!audio) throw new Error("Gemini returned no audio for " + line.id + ": " + JSON.stringify(payload).slice(0, 1400));
      break;
    }
    lastError = "Gemini API HTTP " + response.status + ": " + JSON.stringify(payload);
    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 3) throw new Error(lastError);
    await new Promise(resolve => setTimeout(resolve, attempt * 2500));
  }
  const wav = Buffer.from(audio, "base64");
  if (wav.length < 1000 || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Gemini response for " + line.id + " is not a valid WAV file.");
  }
  const target = path.join(outDir, line.id + ".wav");
  await writeFile(target, wav);
  console.log("Generated " + line.id + " — " + line.speaker + " / " + voice + " (" + wav.length + " bytes)");
}
console.log("Generated " + lines.length + " character dialogue clips with " + model + " using Gemini Developer API.");

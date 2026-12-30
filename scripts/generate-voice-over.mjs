import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dialogue = (process.env.VOICEOVER_TEXT || "").trim();
const voiceInput = process.env.VOICEOVER_VOICE || "Fola";
const voice = voiceInput.split(" (")[0].trim();
const style = process.env.VOICEOVER_STYLE || "Warm, natural, clear";
const expression = process.env.VOICEOVER_EXPRESSION || "none";
const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";

if (!dialogue) throw new Error("VOICEOVER_TEXT is required.");
if (!apiKey) throw new Error("GEMINI_API_KEY is missing from GitHub Actions Secrets.");

const expressionTags = {
  none: "",
  sigh: "<sigh> ",
  whisper: "<whispering> ",
  excited: "<excited> ",
  sad: "<sad> ",
  angry: "<angry> ",
  laughing: "<laughing> ",
  curious: "<curious> "
};
if (!(expression in expressionTags)) throw new Error("Unsupported expression: " + expression);

const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";
const body = {
  contents: [{
    role: "user",
    parts: [{
      text: expressionTags[expression] + dialogue,
      speechMetadata: { style: style + "; speak only the supplied dialogue, naturally and clearly. Do not add or paraphrase words." }
    }]
  }],
  generationConfig: {
    responseModalities: ["AUDIO"],
    speechConfig: { voiceConfig: { voice } }
  }
};

let audio = null;
for (let attempt = 1; attempt <= 3; attempt++) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const payload = await response.json().catch(() => ({}));
  if (response.ok) {
    audio = payload.candidates?.[0]?.content?.parts?.find(part => part.inlineData?.data)?.inlineData?.data || null;
    if (!audio) throw new Error("Gemini returned no audio: " + JSON.stringify(payload).slice(0, 1600));
    break;
  }
  const message = "Gemini API HTTP " + response.status + ": " + JSON.stringify(payload);
  if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 3) throw new Error(message);
  await new Promise(resolve => setTimeout(resolve, attempt * 2500));
}

const wav = Buffer.from(audio, "base64");
if (wav.length < 1000 || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
  throw new Error("Gemini response is not a valid WAV file.");
}
const outDir = path.join(repo, "artifacts");
await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, "voice-over.wav"), wav);
await writeFile(path.join(outDir, "voice-over.json"), JSON.stringify({
  model, voice, style, expression, dialogueCharacters: dialogue.length, audioBytes: wav.length
}, null, 2) + "\n");
console.log("Voice-over generated: " + voice + " | " + style + " | expression=" + expression + " | " + wav.length + " bytes");

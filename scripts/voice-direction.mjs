export const EXPRESSION_CUES = new Set([
  "", "<short pause>", "<long pause>", "<sigh>", "<gasp>", "<laugh>",
  "<chuckle>", "<giggle>", "<breath>", "<cough>", "<yawn>"
]);

export function mapVoiceDirections(dialogues, directions) {
  if (!Array.isArray(directions)) throw new Error("Voice director response must contain a directions array.");
  const expected = new Set(dialogues.map(line => line.id));
  const byId = new Map();
  for (const item of directions) {
    if (!item || typeof item.id !== "string" || !expected.has(item.id)) {
      throw new Error("Voice director returned an unknown dialogue id: " + (item?.id ?? "(missing)"));
    }
    if (byId.has(item.id)) throw new Error("Voice director returned duplicate direction for " + item.id + ".");
    if (typeof item.style !== "string" || !item.style.trim()) throw new Error("Voice direction has no usable style for " + item.id + ".");
    if (!EXPRESSION_CUES.has(item.expression || "")) throw new Error("Unsupported expression cue for " + item.id + ".");
    if (!["subtle", "moderate", "strong"].includes(item.intensity)) throw new Error("Invalid intensity for " + item.id + ".");
    if (!["slow", "measured", "natural", "brisk", "rapid"].includes(item.pace)) throw new Error("Invalid pace for " + item.id + ".");
    if (!["lower", "slightly lower", "natural", "slightly higher", "higher"].includes(item.pitch)) throw new Error("Invalid pitch tendency for " + item.id + ".");
    byId.set(item.id, item);
  }
  for (const line of dialogues) if (!byId.has(line.id)) throw new Error("Voice director omitted dialogue " + line.id + ".");
  return byId;
}

export function attachSceneContext(dialogues, scenes) {
  let cursor = 0;
  const timeline = scenes.map(scene => {
    const start = cursor;
    cursor += Number(scene.duration || 0);
    return { id: scene.id, start, end: cursor, title: scene.title || "", subtitle: scene.subtitle || "", description: scene.description || "", mood: scene.mood || "", action: scene.action || "", visualContext: scene.visualContext || "" };
  });
  return dialogues.map(line => {
    const at = Number(line.start);
    const scene = timeline.find(item => at >= item.start && at < item.end) || null;
    return { id: line.id, speaker: line.speaker, exactText: line.text, start: at, scene };
  });
}

export function resolveSpeakerVoice(line, speakers) {
  const speakerConfig = speakers?.[line.speaker];
  const voice = line.voice || (typeof speakerConfig === "string" ? speakerConfig : speakerConfig?.voice);
  if (typeof voice !== "string" || !voice.trim()) throw new Error("No valid Gemini voice name configured for speaker " + line.speaker + ".");
  return voice.trim();
}

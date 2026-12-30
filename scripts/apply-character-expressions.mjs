import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export function prepareExpressionAssets(character, repo, assetDir) {
  const entries = Object.entries(character.expressions || {});
  const result = {};
  for (const [emotion, asset] of entries) {
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(emotion)) throw new Error("Invalid expression emotion: " + emotion);
    if (typeof asset !== "string" || !asset) throw new Error("Expression asset for " + emotion + " must be a path.");
    const source = path.resolve(repo, asset);
    const rel = path.relative(repo, source);
    if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Expression asset must be inside repository: " + asset);
    const ext = path.extname(source).toLowerCase();
    if (![".png", ".webp"].includes(ext)) throw new Error("Expression asset must be PNG or WebP: " + ext);
    const folder = path.join(assetDir, "characters");
    mkdirSync(folder, { recursive: true });
    const filename = character.id + "-expression-" + emotion + ext;
    copyFileSync(source, path.join(folder, filename));
    result[emotion] = "assets/characters/" + filename;
  }
  return result;
}

export function expressionOverlayMarkup(character, expressions) {
  const entries = Object.entries(expressions || {});
  if (!entries.length) return "";
  return '<div id="' + character.id + '-expressions">' + entries.map(([emotion, src]) =>
    '<img id="' + character.id + '-expression-' + emotion + '" src="' + src + '" alt="" />'
  ).join("") + "</div>";
}

export function expressionOverlayStyles(character, expressions) {
  if (!Object.keys(expressions || {}).length) return "";
  return "#" + character.id + "-expressions{position:absolute;inset:0;pointer-events:none}#" +
    character.id + "-expressions img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transform:scaleX(" +
    (character.flipX ? -1 : 1) + ")}";
}

export function expressionTimeline(character, expressions, dialogues, sceneStart, sceneDuration) {
  const keys = Object.keys(expressions || {});
  if (!keys.length) return "";
  const script = [];
  for (const emotion of keys) script.push('tl.set("#' + character.id + '-expression-' + emotion + '",{opacity:0},0);');
  const neutral = keys.includes("neutral") ? "neutral" : null;
  if (neutral) script.push('tl.set("#' + character.id + '-expression-neutral",{opacity:1},' + character.startAt + ');');
  const sceneEnd = sceneStart + sceneDuration;
  const characterStart = sceneStart + character.startAt;
  const characterEnd = Math.min(sceneEnd, characterStart + character.duration);
  const intervals = dialogues.filter(line => line.speaker === character.speaker && keys.includes(line.emotion || "neutral"))
    .map(line => {
      const start = Math.max(sceneStart, Number(line.start), characterStart);
      const end = Math.min(sceneEnd, Number(line.start) + Number(line.duration), characterEnd);
      return end > start ? { start: start - sceneStart, end: end - sceneStart, emotion: line.emotion || "neutral" } : null;
    }).filter(Boolean).sort((a,b) => a.start-b.start);
  for (const interval of intervals) {
    for (const emotion of keys) script.push('tl.set("#' + character.id + '-expression-' + emotion + '",{opacity:' + (emotion === interval.emotion ? 1 : 0) + '},' + interval.start + ');');
    for (const emotion of keys) script.push('tl.set("#' + character.id + '-expression-' + emotion + '",{opacity:' + (emotion === neutral ? 1 : 0) + '},' + interval.end + ');');
  }
  if (neutral) script.push('tl.set("#' + character.id + '-expression-neutral",{opacity:0},' + (character.startAt + character.duration) + ');');
  return script.join("");
}

export async function applyCharacterExpressions({ repo = process.cwd(), storyFile = "story.json", projectDir = "render-project" } = {}) {
  const manifest = JSON.parse(readFileSync(path.resolve(repo, storyFile), "utf8"));
  const projectPath = path.resolve(repo, projectDir);
  const built = JSON.parse(readFileSync(path.join(projectPath, "experiment-manifest.json"), "utf8"));
  const clips = new Map((built.audio?.dialogues || []).map(clip => [clip.id, clip]));
  const dialogue = (manifest.audio?.dialogues || []).map(line => {
    const clip = clips.get(line.id);
    return clip ? { id: line.id, speaker: line.speaker, start: clip.start, duration: clip.duration, emotion: line.autoDirection?.emotion || "neutral" } : null;
  }).filter(Boolean);
  let sceneStart = 0;
  for (const scene of manifest.scenes || []) {
    const htmlPath = path.join(projectPath, "compositions", scene.id + ".html");
    let html = readFileSync(htmlPath, "utf8");
    for (const character of scene.characters || []) {
      if (!character.expressions || !Object.keys(character.expressions).length) continue;
      if (!character.id || !character.speaker) throw new Error("Expression overlays require character id and speaker.");
      const expressions = prepareExpressionAssets(character, repo, path.join(projectPath, "assets"));
      const style = expressionOverlayStyles(character, expressions);
      const markup = expressionOverlayMarkup(character, expressions);
      const expressionScript = expressionTimeline(character, expressions, dialogue, sceneStart, Number(scene.duration));
      const characterStart = html.indexOf('<div id="' + character.id + '">');
      if (characterStart < 0) throw new Error("Could not locate character layer " + character.id + " in " + scene.id + ".");
      const tags = /<div\b[^>]*>|<\/div>/g;
      tags.lastIndex = characterStart;
      let depth = 0, characterEnd = -1, match;
      while ((match = tags.exec(html))) {
        if (match[0].startsWith("</div")) depth--;
        else depth++;
        if (depth === 0) { characterEnd = match.index; break; }
      }
      if (characterEnd < 0) throw new Error("Unclosed character layer " + character.id + ".");
      const mouthStart = html.indexOf('<div id="' + character.id + '-mouth"', characterStart);
      const overlayPosition = mouthStart >= 0 && mouthStart < characterEnd ? mouthStart : characterEnd;
      html = html.slice(0, overlayPosition) + markup + html.slice(overlayPosition);
      html = html.replace("</style>", style + "</style>");
      const timelineMarker = 'window.__timelines["' + scene.id + '"]=tl;';
      if (!html.includes(timelineMarker)) throw new Error("Could not locate scene timeline in " + scene.id + ".");
      html = html.replace(timelineMarker, expressionScript + timelineMarker);
    }
    writeFileSync(htmlPath, html);
    sceneStart += Number(scene.duration);
  }
  console.log("Applied emotion-matched character expression overlays.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  await applyCharacterExpressions({ storyFile: process.env.STORY_FILE || "story.json" });
}

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export function prepareHeadAsset(character, repo, assetDir) {
  const head = character.head;
  if (!head) return null;
  if (typeof head.image !== "string" || !head.image) throw new Error("Head overlay for " + character.id + " needs an image path.");
  const source = path.resolve(repo, head.image);
  const rel = path.relative(repo, source);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Head asset must be inside repository: " + head.image);
  const ext = path.extname(source).toLowerCase();
  if (![".png", ".webp"].includes(ext)) throw new Error("Head asset must be PNG or WebP: " + ext);
  const x = Number(head.x ?? 50), y = Number(head.y ?? 20);
  const width = Number(head.width ?? 28), height = Number(head.height ?? 24);
  const originX = Number(head.originX ?? 50), originY = Number(head.originY ?? 75);
  if (![x,y,width,height,originX,originY].every(Number.isFinite) ||
      x < 0 || x > 100 || y < 0 || y > 100 || width < 1 || width > 100 || height < 1 || height > 100 ||
      originX < 0 || originX > 100 || originY < 0 || originY > 100) throw new Error("Invalid head overlay placement for " + character.id);
  const folder = path.join(assetDir, "characters");
  mkdirSync(folder, { recursive: true });
  const filename = character.id + "-head" + ext;
  copyFileSync(source, path.join(folder, filename));
  return { src: "assets/characters/" + filename, x, y, width, height, originX, originY };
}

export function headOverlayMarkup(character, head) {
  return head ? '<div id="' + character.id + '-head"><img src="' + head.src + '" alt="" /></div>' : "";
}

export function headOverlayStyles(character, head) {
  if (!head) return "";
  return "#" + character.id + "-head{position:absolute;left:" + head.x + "%;top:" + head.y + "%;width:" + head.width +
    "%;height:" + head.height + "%;transform:translate(-50%,-50%);transform-origin:" + head.originX + "% " + head.originY +
    "%;pointer-events:none}#" + character.id + "-head img{width:100%;height:100%;object-fit:contain;display:block;opacity:1;transform:scaleX(" +
    (character.flipX ? -1 : 1) + ")}";
}

export function headGazeTimeline(character, head, characters, dialogues, sceneStart, sceneDuration) {
  if (!head || !character.speaker) return "";
  const parts = [];
  const sceneEnd = sceneStart + sceneDuration;
  for (const line of dialogues) {
    if (!line.speaker || line.speaker === character.speaker) continue;
    const speaker = characters.find(item => item.speaker === line.speaker);
    if (!speaker) continue;
    const rawStart = Number(line.start), rawEnd = rawStart + Number(line.duration);
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd) || rawEnd <= rawStart) continue;
    const absoluteStart = Math.max(sceneStart, rawStart, sceneStart + character.startAt, sceneStart + speaker.startAt);
    const absoluteEnd = Math.min(sceneEnd, rawEnd, sceneStart + character.startAt + character.duration,
      sceneStart + speaker.startAt + speaker.duration);
    if (absoluteEnd <= absoluteStart) continue;
    const ownX = character.fromX + (character.toX - character.fromX) *
      Math.max(0, Math.min(1, (absoluteStart - sceneStart - character.startAt) / Math.max(0.001, character.duration)));
    const speakerX = speaker.fromX + (speaker.toX - speaker.fromX) *
      Math.max(0, Math.min(1, (absoluteStart - sceneStart - speaker.startAt) / Math.max(0.001, speaker.duration)));
    const rotation = speakerX >= ownX ? 7 : -7;
    const start = absoluteStart - sceneStart, end = absoluteEnd - sceneStart;
    const emotion = String(line.autoDirection?.emotion || "").toLowerCase();
    const alert = /panic|fear|startl|shock|surpris|urgent/.test(emotion);
    const amount = alert ? rotation * 1.35 : rotation;
    parts.push('tl.to("#' + character.id + '-head",{rotation:' + amount.toFixed(2) + ',duration:0.22,ease:"sine.out"},' + start.toFixed(4) + ');');
    parts.push('tl.to("#' + character.id + '-head",{rotation:0,duration:0.24,ease:"sine.inOut"},' + end.toFixed(4) + ');');
  }
  return parts.join("");
}

export async function applyHeadGaze({ repo = process.cwd(), storyFile = "story.json", projectDir = "render-project" } = {}) {
  const manifest = JSON.parse(readFileSync(path.resolve(repo, storyFile), "utf8"));
  const projectPath = path.resolve(repo, projectDir);
  const built = JSON.parse(readFileSync(path.join(projectPath, "experiment-manifest.json"), "utf8"));
  const clips = new Map((built.audio?.dialogues || []).map(clip => [clip.id, clip]));
  const dialogue = (manifest.audio?.dialogues || []).map(line => {
    const clip = clips.get(line.id);
    return clip ? { speaker: line.speaker, start: clip.start, duration: clip.duration, autoDirection: line.autoDirection } : null;
  }).filter(Boolean);
  let sceneStart = 0;
  for (const scene of manifest.scenes || []) {
    const htmlPath = path.join(projectPath, "compositions", scene.id + ".html");
    let html = readFileSync(htmlPath, "utf8");
    const prepared = (scene.characters || []).map(character => ({ character, head: prepareHeadAsset(character, repo, path.join(projectPath, "assets")) })).filter(item => item.head);
    for (const { character, head } of prepared) {
      const marker = '<div id="' + character.id + '">';
      const at = html.indexOf(marker);
      if (at < 0) throw new Error("Could not locate character layer " + character.id + " in " + scene.id + ".");
      const tags = /<div\b[^>]*>|<\/div>/g;
      tags.lastIndex = at;
      let depth = 0, insertAt = -1, match;
      while ((match = tags.exec(html))) {
        if (match[0].startsWith("</div")) depth--;
        else depth++;
        if (depth === 0) { insertAt = match.index; break; }
      }
      if (insertAt < 0) throw new Error("Could not locate character layer end for " + character.id + ".");
      html = html.slice(0, insertAt) + headOverlayMarkup(character, head) + html.slice(insertAt);
      html = html.replace("</style>", headOverlayStyles(character, head) + "</style>");
      const timelineMarker = 'window.__timelines["' + scene.id + '"]=tl;';
      if (!html.includes(timelineMarker)) throw new Error("Could not locate scene timeline in " + scene.id + ".");
      const gaze = headGazeTimeline(character, head, (scene.characters || []).map(c => ({
        ...c, fromX: Number(c.fromX ?? c.x ?? 50), toX: Number(c.toX ?? c.x ?? 50),
        startAt: Number(c.startAt ?? 0), duration: Number(c.duration ?? scene.duration)
      })), dialogue, sceneStart, Number(scene.duration));
      html = html.replace(timelineMarker, gaze + timelineMarker);
    }
    writeFileSync(htmlPath, html);
    sceneStart += Number(scene.duration);
  }
  console.log("Applied independent head-gaze overlays.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  await applyHeadGaze({ storyFile: process.env.STORY_FILE || "story.json" });
}

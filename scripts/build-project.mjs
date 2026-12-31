import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { prepareCharacters, characterStyles, characterMarkup, characterTimeline, interactionTimeline, prepareSceneObjects, sceneObjectStyles, sceneObjectFlightMarkup, sceneObjectFlightStyles, objectInteractionTimeline } from "./character-motion.mjs";
import { analyzePcm16le } from "./audio-mouth-analysis.mjs";
import { lineArtCharacterMarkup, lineArtCharacterTimeline, lineArtStyles } from "./line-art/renderer.mjs";
import { applyAnimationDirection } from "./animation-direction-adapter.mjs";
import { compileRasterRigMarkup, compileRasterRigTimeline } from "./raster-rig.mjs";
import { fileURLToPath } from "node:url";
import { validateIntake } from "./validate-intake.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await readFile(path.resolve(repo, process.env.STORY_FILE || "story.json"), "utf8"));
const requestedAspect = process.env.VIDEO_ASPECT || "16:9";
const downloadQuality = process.env.DOWNLOAD_QUALITY || "240p";
const audioMode = process.env.AUDIO_MODE || "story-audio";
const creatorIntake = process.env.PLATFORM ? {
  ...validateIntake({
    artStyle: process.env.ART_STYLE,
    aspectRatio: requestedAspect,
    platform: process.env.PLATFORM,
    downloadQuality,
    videoType: process.env.VIDEO_TYPE
  })
} : null;
const safeZone = creatorIntake?.safeZone || { top: 8, bottom: 8, left: 8, right: 8 };
if (!["visual-only", "story-audio"].includes(audioMode)) throw new Error("AUDIO_MODE must be visual-only or story-audio.");
if (!["9:16", "16:9"].includes(requestedAspect)) throw new Error("VIDEO_ASPECT must be 9:16 or 16:9.");
const qualityHeights = { "240p": 240, "480p": 480, "720p": 720, "1080p": 1080 };
if (!Object.hasOwn(qualityHeights, downloadQuality)) throw new Error("DOWNLOAD_QUALITY must be 240p, 480p, 720p or 1080p.");
const sourceDuration = manifest.scenes.reduce((sum, scene) => sum + Number(scene.duration || 0), 0);
const fps = manifest.project.fps;
const shortSide = qualityHeights[downloadQuality];
const longSide = Math.ceil(shortSide * 16 / 9 / 2) * 2;
const width = requestedAspect === "9:16" ? shortSide : longSide;
const height = requestedAspect === "9:16" ? longSide : shortSide;
const typeScale = Math.min(width / 1920, height / 1080);
const eyebrowSize = Math.max(8, 28 * typeScale);
const titleSize = Math.max(18, 94 * typeScale);
const subtitleSize = Math.max(12, 38 * typeScale);
const eyebrowTracking = Math.max(1.5, 7 * typeScale);
const titleTracking = Math.min(-0.5, -3 * typeScale);
const titleGap = Math.max(6, 22 * typeScale);
const ruleWidth = Math.max(32, 140 * typeScale);
const ruleHeight = Math.max(2, 6 * typeScale);
const ruleGap = Math.max(10, 42 * typeScale);
manifest.project.width = width;
manifest.project.height = height;
if (!Array.isArray(manifest.scenes) || manifest.scenes.length < 1) {
  throw new Error("story.json must contain at least one scene.");
}
const totalDuration = manifest.scenes.reduce((sum, scene) => sum + Number(scene.duration || 0), 0);
const audioConfig = manifest.audio || {};
const dialogueConfigs = audioMode === "story-audio" && Array.isArray(audioConfig.dialogues) ? audioConfig.dialogues : [];
if (!(width > 0 && height > 0 && fps > 0 && totalDuration > 0)) {
  throw new Error("Project dimensions, fps and total duration must be positive.");
}
const out = path.join(repo, "render-project");
rmSync(out, { recursive: true, force: true });
execFileSync("npx", ["--yes", "hyperframes@0.10.82", "init", out, "--skip-skills", "--non-interactive", "--resolution", width > height ? "landscape" : "portrait"], { cwd: repo, stdio: "inherit" });

const assetDir = path.join(out, "assets");
const compositionDir = path.join(out, "compositions");
mkdirSync(assetDir, { recursive: true });
mkdirSync(compositionDir, { recursive: true });

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}
function makeSvg(scene) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">' +
    '<defs><linearGradient id="sky" x2="1" y2="1"><stop stop-color="' + esc(scene.startColor || "#101b35") + '"/><stop offset="1" stop-color="' + esc(scene.endColor || "#315b72") + '"/></linearGradient></defs>' +
    '<rect width="100%" height="100%" fill="url(#sky)"/><circle cx="1480" cy="260" r="118" fill="' + esc(scene.accent || "#f5c76b") + '" opacity=".85"/>' +
    '<path d="M0 760 Q350 470 720 760 T1440 700 T1920 650 V1080 H0Z" fill="#0a1726" opacity=".45"/>' +
    '<path d="M0 880 Q420 600 900 850 T1920 790 V1080 H0Z" fill="#07131e" opacity=".48"/>' +
    '<path d="M0 970 Q520 760 1000 940 T1920 900 V1080 H0Z" fill="#050d16" opacity=".42"/></svg>';
}
function prepareSceneImage(scene) {
  if (!scene.image) {
    const filename = scene.id + ".svg";
    writeFileSync(path.join(assetDir, filename), makeSvg(scene));
    return filename;
  }
  const source = path.resolve(repo, scene.image);
  const relative = path.relative(repo, source);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Scene image must be inside the repository: " + scene.image);
  }
  const ext = path.extname(source).toLowerCase();
  if (![".png", ".jpg", ".jpeg", ".webp", ".svg"].includes(ext)) {
    throw new Error("Unsupported scene image format for " + scene.id + ": " + ext);
  }
  const filename = scene.id + ext;
  copyFileSync(source, path.join(assetDir, filename));
  return filename;
}
async function prepareDialogues() {
  const clips = [];
  let previousDialogueEnd = 0;
  let previousSpeaker = null;
  const sameSpeakerGap = Math.max(0, Number(audioConfig.timing?.sameSpeakerGap ?? 0.18));
  const speakerChangeGap = Math.max(0, Number(audioConfig.timing?.speakerChangeGap ?? 0.55));
  for (const [index, dialogue] of dialogueConfigs.entries()) {
    if (!/^[a-z0-9-]+$/.test(dialogue.id || "") || !dialogue.speaker || !dialogue.text) throw new Error("Dialogue entry " + index + " needs id, speaker and exact text.");
    const relativeSource = dialogue.audio || path.join("assets", "audio", dialogue.id + ".wav");
    const source = path.resolve(repo, relativeSource);
    const relative = path.relative(repo, source);
    if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("Dialogue audio must be inside repository: " + relativeSource);
    const ext = path.extname(source).toLowerCase();
    if (![".wav", ".mp3", ".m4a", ".aac", ".ogg", ".flac"].includes(ext)) throw new Error("Unsupported dialogue audio format: " + ext);
    await readFile(source).catch(() => { throw new Error("Missing audio for " + dialogue.id + ". Supply a prepared audio file via dialogue.audio or assets/audio/" + dialogue.id + ".wav."); });
    const folder = path.join(assetDir, "dialogue");
    mkdirSync(folder, { recursive: true });
    const filename = dialogue.id + ext;
    copyFileSync(source, path.join(folder, filename));
    const requestedStart = Number(dialogue.start);
    const gap = previousSpeaker === null ? 0 : (previousSpeaker === dialogue.speaker ? sameSpeakerGap : speakerChangeGap);
    const start = Math.max(requestedStart, previousDialogueEnd + gap);
    const volume = Number(dialogue.volume ?? 1);
    if (!Number.isFinite(start) || start < 0 || volume < 0 || volume > 2) throw new Error("Invalid start/volume for " + dialogue.id);
    const audioPath = path.join(folder, filename);
    const duration = Number(execFileSync("ffprobe", ["-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",audioPath], { encoding:"utf8" }).trim());
    if (!(duration > 0) || start + duration > totalDuration + 0.001) throw new Error("Dialogue " + dialogue.id + " exceeds project duration.");
    const pcm = execFileSync("ffmpeg", ["-v","error","-i",audioPath,"-f","s16le","-acodec","pcm_s16le","-ac","1","-ar","16000","pipe:1"], { maxBuffer: 64 * 1024 * 1024 });
    const mouthActivity = analyzePcm16le(pcm, { sampleRate: 16000, frameMs: 40, minOpenMs: 80 });
    clips.push({ id: dialogue.id, speaker: dialogue.speaker, text: dialogue.text, file: filename, start, duration, volume, mouthActivity, autoDirection: dialogue.autoDirection || null });
    previousDialogueEnd = start + duration;
    previousSpeaker = dialogue.speaker;
  }
  return clips;
}
const dialogueClips = audioMode === "story-audio" ? await prepareDialogues() : [];

function sceneHtml(scene, imageFile, characters = [], objects = [], dialogueClips = [], sceneStart = 0, lineArtCharacters = [], rasterRigCharacters = []) {
  const motion = scene.motion || {};
  const zoomFrom = Number(motion.zoomFrom ?? 1.02);
  const zoomTo = Number(motion.zoomTo ?? 1.12);
  const xFrom = Number(motion.xFrom ?? 0);
  const xTo = Number(motion.xTo ?? (scene.camera === "left" ? -2.5 : scene.camera === "right" ? 2.5 : 0));
  const yFrom = Number(motion.yFrom ?? 0);
  const yTo = Number(motion.yTo ?? 0);
  const duration = Number(scene.duration);
  const accent = esc(scene.accent || "#f5c76b");
  const id = scene.id;
  return '<template><style>' +
    '#root{position:absolute;inset:0;overflow:hidden;background:#101820;color:#fff;font-family:Inter,Arial,sans-serif}' +
    '#' + id + '-world{position:absolute;inset:0;overflow:hidden;transform-origin:center center}' +
    '#' + id + '-bg{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;transform-origin:center center}' +
    '#' + id + '-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.52),rgba(0,0,0,.04) 85%),linear-gradient(0deg,rgba(0,0,0,.35),transparent 60%)}' +
    '#' + id + '-atmosphere{position:absolute;inset:0;pointer-events:none;opacity:0;mix-blend-mode:screen;background:radial-gradient(circle at 52% 58%,rgba(255,218,145,.32),transparent 68%)}' +
    '#' + id + '-copy{position:absolute;left:' + safeZone.left + '%;top:' + safeZone.top + '%;width:' + (100 - safeZone.left - safeZone.right) + '%;height:' + (100 - safeZone.top - safeZone.bottom) + '%;display:flex;flex-direction:column;justify-content:center}' +
    '#' + id + '-eyebrow{color:' + accent + ';font-size:' + eyebrowSize + 'px;letter-spacing:' + eyebrowTracking + 'px;font-weight:700;margin-bottom:' + Math.max(6, 28 * typeScale) + 'px}' +
    '#' + id + '-title{font-size:' + titleSize + 'px;line-height:1.04;font-weight:800;letter-spacing:' + titleTracking + 'px;margin:0 0 ' + titleGap + 'px}' +
    '#' + id + '-subtitle{font-size:' + subtitleSize + 'px;line-height:1.3;color:#e7edf3;margin:0}' +
    '#' + id + '-rule{width:' + ruleWidth + 'px;height:' + ruleHeight + 'px;background:' + accent + ';margin-top:' + ruleGap + 'px;transform-origin:left center}' +
    characterStyles(characters) + lineArtStyles() + sceneObjectStyles(objects) + sceneObjectFlightStyles(objects) +
    '</style><div id="root" data-composition-id="' + id + '" data-width="' + width + '" data-height="' + height + '">' +
    '<div id="' + id + '-world"><img id="' + id + '-bg" src="assets/' + imageFile + '"/><div id="' + id + '-shade"></div><div id="' + id + '-atmosphere"></div>' + characterMarkup(characters, objects) + lineArtCharacters.map(lineArtCharacterMarkup).join('') + rasterRigCharacters.map(c => c.rasterMarkup).join('') + sceneObjectFlightMarkup(objects) + '</div>' +
    '<div id="' + id + '-copy"><div id="' + id + '-eyebrow">' + esc(scene.eyebrow || "") + '</div>' +
    '<h1 id="' + id + '-title">' + esc(scene.title || "") + '</h1><p id="' + id + '-subtitle">' + esc(scene.subtitle || "") + '</p>' +
    '<div id="' + id + '-rule"></div></div></div><script>' +
    'window.__timelines=window.__timelines||{};const tl=gsap.timeline({paused:true});' +
    'tl.fromTo("#' + id + '-world",{scale:' + zoomFrom + ',x:"' + xFrom + '%",y:"' + yFrom + '%"},{scale:' + zoomTo + ',x:"' + xTo + '%",y:"' + yTo + '%",duration:' + duration + ',ease:"none"},0);' +
    characterTimeline(characters, dialogueClips, sceneStart, duration) + lineArtCharacters.map(c => lineArtCharacterTimeline(c, duration, c.fps)).join('') + rasterRigCharacters.map(c => c.rasterTimeline).join('') + interactionTimeline(characters, scene.interactions || [], duration) + objectInteractionTimeline(objects, scene.interactions || [], characters, duration) +
    'tl.fromTo("#' + id + '-eyebrow",{opacity:0,y:24},{opacity:1,y:0,duration:.8,ease:"power3.out"},.35);' +
    'tl.fromTo("#' + id + '-title",{opacity:0,y:42,filter:"blur(10px)"},{opacity:1,y:0,filter:"blur(0px)",duration:1.1,ease:"power3.out"},.8);' +
    'tl.fromTo("#' + id + '-subtitle",{opacity:0,y:24},{opacity:1,y:0,duration:.9,ease:"power2.out"},1.7);' +
    'tl.fromTo("#' + id + '-rule",{scaleX:0},{scaleX:1,duration:.9,ease:"power2.out"},2.5);' +
    'window.__timelines["' + id + '"]=tl;</script></template>';
}

let cursor = 0;
const hosts = [];
const sceneRecords = [];
const lineArtMotionRecords = [];
const rasterRigMotionRecords = [];
const animationDirectionAdapterRecords = [];
for (const originalScene of manifest.scenes) {
  if (!/^[a-z0-9-]+$/.test(originalScene.id || "") || !(Number(originalScene.duration) > 0)) {
    throw new Error("Invalid scene definition: " + originalScene.id);
  }
  const directed = applyAnimationDirection(originalScene);
  const scene = directed.scene;
  const imageFile = prepareSceneImage(scene);
  animationDirectionAdapterRecords.push(directed.report);
  const lineArtCharacters = (scene.characters || []).filter(c => c.engine === "line-art");
  const rasterRigCharacters = (scene.characters || []).filter(c => c.engine === "raster-rig").map(character => {
    if (!character.rig) throw new Error("Raster-rig character " + character.id + " needs a rig definition.");
    const rasterMarkup = compileRasterRigMarkup(character.rig);
    const rasterTimeline = compileRasterRigTimeline(character.rig, character.rigTracks || [], Number(scene.duration));
    rasterRigMotionRecords.push({ sceneId: scene.id, characterId: character.id, engine: "raster-rig", jointCount: character.rig.joints.length, layerCount: character.rig.layers.length, trackCount: (character.rigTracks || []).length });
    return { ...character, rasterMarkup, rasterTimeline };
  });
  for (const character of lineArtCharacters) {
    lineArtMotionRecords.push({
      sceneId: scene.id,
      sceneDuration: Number(scene.duration),
      characterId: character.id,
      engine: "line-art",
      adapter: "svg",
      gait: character.gait || "walk",
      facing: character.facing || "right",
      speed: Number(character.speed ?? 1),
      strideLength: Number(character.strideLength ?? 1),
      easing: character.easing || "linear",
      startAt: Number(character.startAt ?? 0),
      duration: Number(character.duration ?? (Number(scene.duration) - Number(character.startAt ?? 0))),
      fps: Number(character.fps ?? 12),
      actions: (character.actions || []).map(action => ({ type: action.type, start: Number(action.start ?? 0), duration: Number(action.duration ?? 0.6) }))
    });
  }
  const overlayScene = { ...scene, characters: (scene.characters || []).filter(c => c.engine !== "line-art" && c.engine !== "raster-rig") };
  const characters = prepareCharacters(overlayScene, repo, assetDir);
  const objects = prepareSceneObjects(scene, characters, repo, assetDir);
  writeFileSync(path.join(compositionDir, scene.id + ".html"), sceneHtml(scene, imageFile, characters, objects, dialogueClips, cursor, lineArtCharacters, rasterRigCharacters));
  hosts.push('<div id="' + scene.id + '" data-composition-id="' + scene.id + '" data-composition-src="compositions/' + scene.id + '.html" data-start="' + cursor + '" data-duration="' + scene.duration + '" data-track-index="1" data-width="' + width + '" data-height="' + height + '"></div>');
  sceneRecords.push({ id: scene.id, duration: Number(scene.duration), image: scene.image || null, renderedAsset: imageFile, characters: characters.map(c => ({ id: c.id, motion: c.motion, frameCount: c.frames.length })).concat(lineArtCharacters.map(c => ({ id: c.id, engine: c.engine, gait: c.gait || "walk" })), rasterRigCharacters.map(c => ({ id: c.id, engine: c.engine, jointCount: c.rig.joints.length }))) });
  cursor += Number(scene.duration);
}
const rootHtml = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=' + width + ',height=' + height + '"><title>' + esc(manifest.project.title) + '</title>' +
  '<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script></head><body>' +
  '<style>html,body{margin:0;padding:0;background:#101820;color:#fff}#root{color:#fff}</style><div id="root" data-composition-id="main" data-start="0" data-duration="' + totalDuration + '" data-width="' + width + '" data-height="' + height + '">' +
  hosts.join("\n") +
  dialogueClips.map(clip => '<audio id="dialogue-' + clip.id + '" class="clip" src="assets/dialogue/' + clip.file + '" data-start="' + clip.start + '" data-duration="' + clip.duration + '" data-track-index="2" data-volume="' + clip.volume + '" preload="auto"></audio>').join("") +
  (audioMode === "story-audio" ? '<audio id="music-bed" class="clip" src="assets/music-bed.mp3" data-start="0" data-duration="' + totalDuration + '" data-track-index="3" data-volume="0.12"></audio>' : "") +
  '</div><script>window.__timelines=window.__timelines||{};window.__timelines["main"]=gsap.timeline({paused:true});</script></body></html>';
writeFileSync(path.join(out, "index.html"), rootHtml);
if (audioMode === "story-audio") {
  const ambientTones = [
    "0.10*sin(2*PI*110*t)",
    "0.075*sin(2*PI*164.81*t)",
    "0.06*sin(2*PI*220*t)",
    "0.045*sin(2*PI*261.63*t)",
    "0.025*sin(2*PI*329.63*t)"
  ].join("+");
  execFileSync("ffmpeg", [
    "-y", "-f", "lavfi", "-i", "aevalsrc=" + ambientTones + ":s=44100:d=" + totalDuration,
    "-af", "lowpass=f=1400,aecho=0.8:0.7:75:0.22,volume=0.35,afade=t=in:st=0:d=2,afade=t=out:st=" + Math.max(0, totalDuration - 3) + ":d=3",
    "-ac", "2", "-codec:a", "libmp3lame", "-b:a", "160k", path.join(assetDir, "music-bed.mp3")
  ], { stdio: "inherit" });
  
}
writeFileSync(path.join(out, "experiment-manifest.json"), JSON.stringify({ title: manifest.project.title, width, height, fps, duration: totalDuration, aspectRatio: requestedAspect, downloadQuality, creatorIntake, scenes: sceneRecords, audio: { mode: audioMode, dialogues: dialogueClips } }, null, 2));
writeFileSync(path.join(out, "animation-direction-adapter-report.json"), JSON.stringify({
  engine: "hyper-ts-animation-direction-adapter",
  scenes: animationDirectionAdapterRecords
}, null, 2));
writeFileSync(path.join(out, "line-art-motion-report.json"), JSON.stringify({
  engine: "hyper-ts-line-art",
  adapter: "svg",
  sceneCount: manifest.scenes.length,
  characterCount: lineArtMotionRecords.length,
  characters: lineArtMotionRecords
}, null, 2));
writeFileSync(path.join(out, "raster-rig-motion-report.json"), JSON.stringify({ engine: "hyper-ts-raster-rig", adapter: "joint-pivot-dom", characterCount: rasterRigMotionRecords.length, characters: rasterRigMotionRecords }, null, 2));
console.log("Built " + manifest.scenes.length + " scenes (" + totalDuration + "s) in " + out);

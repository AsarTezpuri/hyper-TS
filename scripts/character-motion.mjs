import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";

export function prepareCharacters(scene, repo, assetDir) {
  return (scene.characters || []).map((c, index) => {
    const id = c.id || scene.id + "-character-" + (index + 1);
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error("Invalid character id: " + id);
    const frames = Array.isArray(c.frames) && c.frames.length ? c.frames : (c.image ? [c.image] : []);
    if (!frames.length) throw new Error("Character " + id + " needs image or frames.");
    const copied = frames.map((asset, i) => {
      const source = path.resolve(repo, asset);
      const rel = path.relative(repo, source);
      if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Character asset must be inside repository: " + asset);
      const ext = path.extname(source).toLowerCase();
      if (![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) throw new Error("Unsupported character frame: " + ext);
      const folder = path.join(assetDir, "characters");
      mkdirSync(folder, { recursive: true });
      const filename = id + "-" + String(i).padStart(3, "0") + ext;
      copyFileSync(source, path.join(folder, filename));
      return "assets/characters/" + filename;
    });
    let mouth = null;
    if (c.mouth) {
      if (!c.speaker) throw new Error("Character " + id + " needs speaker when mouth animation is configured.");
      const mouthFiles = {};
      for (const pose of ["closed", "open"]) {
        const asset = c.mouth[pose];
        if (typeof asset !== "string" || !asset) throw new Error("Character " + id + " mouth needs " + pose + " image.");
        const source = path.resolve(repo, asset);
        const rel = path.relative(repo, source);
        if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Mouth asset must be inside repository: " + asset);
        const ext = path.extname(source).toLowerCase();
        if (![".png", ".webp"].includes(ext)) throw new Error("Mouth pose must be PNG or WebP: " + ext);
        const folder = path.join(assetDir, "characters");
        mkdirSync(folder, { recursive: true });
        const filename = id + "-mouth-" + pose + ext;
        copyFileSync(source, path.join(folder, filename));
        mouthFiles[pose] = "assets/characters/" + filename;
      }
      const x = Number(c.mouth.x ?? 50), y = Number(c.mouth.y ?? 35);
      const width = Number(c.mouth.width ?? 18), height = Number(c.mouth.height ?? 10);
      if (![x,y,width,height].every(Number.isFinite) || x < -100 || x > 200 || y < -100 || y > 200 || width < 10 || width > 300 || height < 10 || height > 300)
        throw new Error("Invalid mouth placement for " + id);
      mouth = { ...mouthFiles, x, y, width, height };
    }
    const arms = {};
    if (c.arms != null) {
      for (const side of ["left", "right"]) {
        const raw = c.arms[side];
        if (!raw) continue;
        const legacy = typeof raw.image === "string";
        const upperRaw = legacy ? raw : raw.upper;
        if (!upperRaw || typeof upperRaw.image !== "string" || !upperRaw.image)
          throw new Error("Character " + id + " " + side + " arm needs an upper image.");
        const copySegment = (segment, name, defaults) => {
          if (!segment || typeof segment.image !== "string" || !segment.image)
            throw new Error("Character " + id + " " + side + " arm needs " + name + " image.");
          const source = path.resolve(repo, segment.image);
          const rel = path.relative(repo, source);
          if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Arm asset must be inside repository: " + segment.image);
          const ext = path.extname(source).toLowerCase();
          if (![".png", ".webp"].includes(ext)) throw new Error("Arm overlay must be PNG or WebP: " + ext);
          const x = Number(segment.x ?? defaults.x), y = Number(segment.y ?? defaults.y);
          const width = Number(segment.width ?? defaults.width), height = Number(segment.height ?? defaults.height);
          const pivotX = Number(segment.pivotX ?? defaults.pivotX), pivotY = Number(segment.pivotY ?? defaults.pivotY);
          const rotation = Number(segment.rotation ?? 0);
          if (![x,y,width,height,pivotX,pivotY,rotation].every(Number.isFinite) ||
              x < 0 || x > 100 || y < 0 || y > 100 || width < 1 || width > 100 ||
              height < 1 || height > 100 || pivotX < 0 || pivotX > 100 || pivotY < 0 || pivotY > 100 ||
              rotation < -180 || rotation > 180) throw new Error("Invalid " + side + " " + name + " placement for " + id);
          const folder = path.join(assetDir, "characters");
          mkdirSync(folder, { recursive: true });
          const filename = id + "-arm-" + side + "-" + name + ext;
          copyFileSync(source, path.join(folder, filename));
          return { image: "assets/characters/" + filename, x, y, width, height, pivotX, pivotY, rotation };
        };
        const upper = copySegment(upperRaw, "upper", {
          x: side === "left" ? 22 : 58, y: 38, width: 42, height: 38,
          pivotX: side === "left" ? 88 : 12, pivotY: 18
        });
        const forearm = !legacy && raw.forearm ? copySegment(raw.forearm, "forearm", {
          x: 55, y: 48, width: 88, height: 88, pivotX: 10, pivotY: 18
        }) : null;
        if (!legacy && raw.hand && !forearm) throw new Error("Character " + id + " " + side + " hand overlay needs a forearm segment.");
        const hand = !legacy && raw.hand ? copySegment(raw.hand, "hand", {
          x: 78, y: 64, width: 42, height: 42, pivotX: 12, pivotY: 50
        }) : null;
        arms[side] = { ...upper, forearm, hand };
      }
    }
    const motion = c.motion || "idle";
    if (!["idle","walk","run","enter-left","enter-right","exit-left","exit-right","gesture","turn","sit","fall"].includes(motion))
      throw new Error("Unsupported motion " + motion + " for " + id);
    const fps = Number(c.fps ?? (motion === "run" ? 12 : 8));
    const x = Number(c.x ?? 50), fromX = Number(c.fromX ?? (motion === "enter-left" ? -25 : motion === "enter-right" ? 110 : x));
    const toX = Number(c.toX ?? (["walk","run"].includes(motion) ? Math.min(100, fromX + 18) : motion === "enter-left" || motion === "enter-right" ? 50 : motion === "exit-left" ? -25 : motion === "exit-right" ? 110 : fromX));
    const y = Number(c.y ?? 55), width = Number(c.width ?? 22), height = Number(c.height ?? 48);
    const startAt = Number(c.startAt ?? 0), duration = Number(c.duration ?? scene.duration);
    if (!(fps >= 1 && fps <= 30) || ![x,fromX,toX,y,width,height,startAt,duration].every(Number.isFinite) || y < 0 || y > 100 || width < 1 || width > 100 || height < 1 || height > 100 || startAt < 0 || duration <= 0 || startAt + duration > Number(scene.duration) + 0.001)
      throw new Error("Invalid character timing or placement for " + id);
    return { id, speaker: c.speaker || null, frames: copied, motion, fps, fromX, toX, y, width, height, startAt, duration, flipX: Boolean(c.flipX), mouth, arms };
  });
}

export function characterStyles(characters) {
  return characters.map(c => {
    const base = "#" + c.id + "{position:absolute;left:0;top:" + c.y + "%;width:" + c.width + "%;height:" + c.height + "%;transform:translate(-50%,-50%);pointer-events:none}#" + c.id + " img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transform:scaleX(" + (c.flipX ? -1 : 1) + ")}";
    const mouth = c.mouth ? "#" + c.id + "-mouth{position:absolute;left:" + c.mouth.x + "%;top:" + c.mouth.y + "%;width:" + c.mouth.width + "%;height:" + c.mouth.height + "%}#" + c.id + "-mouth img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transform:scaleX(" + (c.flipX ? -1 : 1) + ")}" : "";
    const arms = Object.entries(c.arms || {}).map(([side, arm]) => {
      const upper = "#" + c.id + "-arm-" + side + "{position:absolute;left:" + arm.x + "%;top:" + arm.y + "%;width:" + arm.width + "%;height:" + arm.height + "%;transform-origin:" + arm.pivotX + "% " + arm.pivotY + "%;transform:rotate(" + arm.rotation + "deg);opacity:0;pointer-events:none}#" + c.id + "-arm-" + side + " img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:1}";
      const lower = arm.forearm ? "#" + c.id + "-arm-" + side + "-forearm{position:absolute;left:" + arm.forearm.x + "%;top:" + arm.forearm.y + "%;width:" + arm.forearm.width + "%;height:" + arm.forearm.height + "%;transform-origin:" + arm.forearm.pivotX + "% " + arm.forearm.pivotY + "%;transform:rotate(" + arm.forearm.rotation + "deg)}#" + c.id + "-arm-" + side + "-forearm img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:1}" : "";
      const wrist = arm.hand && arm.forearm ? "#" + c.id + "-arm-" + side + "-hand{position:absolute;left:" + arm.hand.x + "%;top:" + arm.hand.y + "%;width:" + arm.hand.width + "%;height:" + arm.hand.height + "%;transform-origin:" + arm.hand.pivotX + "% " + arm.hand.pivotY + "%;transform:rotate(" + arm.hand.rotation + "deg)}#" + c.id + "-arm-" + side + "-hand img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:1}" : "";
      return upper + lower + wrist;
    }).join("");
    return base + mouth + arms;
  }).join("");
}

export function characterMarkup(characters, objects = []) {
  return characters.map(c => '<div id="' + c.id + '">' +
    c.frames.map((frame, i) => '<img id="' + c.id + '-frame-' + i + '" src="' + frame + '"/>').join("") +
    (c.mouth ? '<div id="' + c.id + '-mouth"><img id="' + c.id + '-mouth-closed" src="' + c.mouth.closed + '" style="opacity:0"/><img id="' + c.id + '-mouth-open" src="' + c.mouth.open + '"/></div>' : '') +
    Object.entries(c.arms || {}).map(([side, arm]) => {
      const props = sceneObjectMarkup(objects, c.id, side).map(object => object.marker).join("");
      return '<div id="' + c.id + '-arm-' + side + '"><img src="' + arm.image + '"/>' +
        (arm.forearm ? '<div id="' + c.id + '-arm-' + side + '-forearm"><img src="' + arm.forearm.image + '"/>' +
          (arm.hand ? '<div id="' + c.id + '-arm-' + side + '-hand"><img src="' + arm.hand.image + '"/>' + props + '</div>' : '') + '</div>' : '') + '</div>';
    }).join("") +
    '</div>').join("");
}

export function characterDialogueIntervals(character, dialogues = [], sceneStart = 0, sceneDuration = Infinity) {
  const sceneEnd = sceneStart + sceneDuration;
  return dialogues
    .filter(dialogue => dialogue.speaker === character.speaker)
    .map(dialogue => {
      const dialogueStart = Number(dialogue.start);
      const dialogueEnd = dialogueStart + Number(dialogue.duration);
      if (!Number.isFinite(dialogueStart) || !Number.isFinite(dialogueEnd) || !(dialogueEnd > dialogueStart)) return null;
      const start = Math.max(0, dialogueStart - sceneStart, character.startAt);
      const end = Math.min(sceneEnd, dialogueEnd) - sceneStart;
      const clippedEnd = Math.min(end, character.startAt + character.duration);
      return clippedEnd > start ? { start, end: clippedEnd, dialogue } : null;
    })
    .filter(Boolean);
}


export function dialogueBodyActionTimeline(character, dialogues = [], sceneStart = 0, sceneDuration = Infinity) {
  const intervals = characterDialogueIntervals(character, dialogues, sceneStart, sceneDuration);
  const parts = [];
  for (const interval of intervals) {
    const direction = interval.dialogue.autoDirection || {};
    const emotion = String(direction.emotion || "").toLowerCase();
    const intensity = direction.intensity || "moderate";
    const end = interval.end;
    const span = Math.max(0.25, Math.min(0.8, end - interval.start));
    const power = intensity === "strong" ? 1.8 : intensity === "subtle" ? 0.65 : 1.15;
    let rotation = 0, lift = 0, scale = 1;
    if (/panic|fear|startl|shock|surpris/.test(emotion)) { rotation = -5 * power; lift = -1.4 * power; scale = 1.035; }
    else if (/anger|frustrat|determined|defian/.test(emotion)) { rotation = 3 * power; lift = -0.6 * power; scale = 1.02; }
    else if (/regret|sad|disappoint|sorrow/.test(emotion)) { rotation = -2.5 * power; lift = 1.0 * power; scale = 0.985; }
    else if (/confiden|boast|amused|joy|happy|excite/.test(emotion)) { rotation = 2.5 * power; lift = -0.9 * power; scale = 1.025; }
    else if (/curious|skeptic|question/.test(emotion)) { rotation = 3 * power; lift = -0.4 * power; scale = 1.01; }
    if (!rotation && !lift) continue;
    const start = interval.start;
    parts.push('tl.to("#' + character.id + '",{rotation:' + rotation.toFixed(2) + ',y:"' + (lift >= 0 ? "+=" : "-=") + Math.abs(lift).toFixed(2) + 'vh",scale:' + scale.toFixed(3) + ',duration:' + span.toFixed(2) + ',ease:"sine.out",yoyo:true,repeat:1},' + start + ');');
    parts.push('tl.set("#' + character.id + '",{rotation:0,scale:1},' + end + ');');
  }
  return parts.join("");
}

export function listenerReactionTimeline(character, characters = [], dialogues = [], sceneStart = 0, sceneDuration = Infinity) {
  if (!character.speaker) return "";
  const parts = [];
  const sceneEnd = sceneStart + sceneDuration;
  for (const line of dialogues) {
    if (!line.speaker || line.speaker === character.speaker) continue;
    const speaker = characters.find(item => item.speaker === line.speaker);
    if (!speaker) continue;
    const rawStart = Number(line.start);
    const rawEnd = rawStart + Number(line.duration);
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd) || rawEnd <= rawStart) continue;
    const start = Math.max(0, rawStart - sceneStart, character.startAt);
    const end = Math.min(sceneEnd, rawEnd) - sceneStart;
    const clippedEnd = Math.min(end, character.startAt + character.duration);
    if (clippedEnd <= start) continue;
    const ownX = character.fromX + (character.toX - character.fromX) *
      Math.max(0, Math.min(1, (start - character.startAt) / Math.max(0.001, character.duration)));
    const speakerX = speaker.fromX + (speaker.toX - speaker.fromX) *
      Math.max(0, Math.min(1, (start - speaker.startAt) / Math.max(0.001, speaker.duration)));
    const turn = speakerX >= ownX ? 2.2 : -2.2;
    const emotion = String(line.autoDirection?.emotion || "").toLowerCase();
    const alert = /panic|fear|startl|shock|surpris|urgent/.test(emotion);
    const dip = alert ? -0.85 : -0.45;
    const span = Math.min(0.28, Math.max(0.16, clippedEnd - start));
    parts.push('tl.to("#' + character.id + '",{rotation:' + turn.toFixed(1) +
      ',y:"-=' + Math.abs(dip).toFixed(2) + 'vh",duration:' + span.toFixed(2) +
      ',ease:"sine.out",yoyo:true,repeat:1},' + start + ');');
    parts.push('tl.set("#' + character.id + '",{rotation:0},' + clippedEnd + ');');
  }
  return parts.join("");
}


export function prepareSceneObjects(scene, characters, repo, assetDir) {
  return (scene.objects || []).map((raw, index) => {
    const id = raw.id || scene.id + "-object-" + (index + 1);
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error("Invalid scene object id: " + id);
    const owner = characters.find(character => character.id === raw.character);
    if (!owner) throw new Error("Scene object " + id + " needs a valid character owner.");
    const source = path.resolve(repo, raw.image || ""), rel = path.relative(repo, source);
    if (!raw.image || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Scene object asset must be inside repository: " + raw.image);
    const ext = path.extname(source).toLowerCase();
    if (![".png", ".webp", ".jpg", ".jpeg"].includes(ext)) throw new Error("Unsupported scene object image: " + ext);
    const x = Number(raw.x ?? 90), y = Number(raw.y ?? 35), width = Number(raw.width ?? 130), height = Number(raw.height ?? 130);
    if (![x,y,width,height].every(Number.isFinite) || x < 0 || x > 100 || y < 0 || y > 100 || width < 1 || width > 100 || height < 1 || height > 100) throw new Error("Invalid scene object placement for " + id);
    const folder = path.join(assetDir, "objects"); mkdirSync(folder, { recursive: true });
    const filename = id + ext; copyFileSync(source, path.join(folder, filename));
    const arm = raw.arm === "left" ? "left" : "right";
    if (!owner.arms?.[arm]?.hand) throw new Error("Scene object " + id + " needs an authored " + arm + " hand rig on " + owner.id + ".");
    return { id, character: owner.id, arm, image: "assets/objects/" + filename, x, y, width, height };
  });
}
export function sceneObjectStyles(objects = []) {
  return objects.map(o => "#" + o.id + ",[id^=\"" + o.id + "-handoff-\"]{position:absolute;left:" + o.x + "%;top:" + o.y + "%;width:" + o.width + "%;height:" + o.height + "%;transform:translate(-50%,-50%) scale(.82);transform-origin:center center;opacity:0;pointer-events:none;z-index:12}#" + o.id + " img,[id^=\"" + o.id + "-handoff-\"] img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}").join("");
}
export function sceneObjectMarkup(objects = [], characterId = null, handSide = null) {
  return objects.map(o => {
    const owner = characterId === o.character && handSide === o.arm;
    const markerId = owner ? o.id : o.id + "-handoff-" + characterId + "-" + handSide;
    return { character:o.character, arm:o.arm, marker:'<div id="' + markerId + '"><img src="' + o.image + '"/></div>' };
  });
}
export function sceneObjectFlightMarkup(objects = []) {
  return objects.map(o => '<div id="' + o.id + '-flight"><img src="' + o.image + '"/></div>').join("");
}
export function sceneObjectFlightStyles(objects = []) {
  return objects.map(o => "#" + o.id + "-flight{position:absolute;left:50%;top:50%;width:" + o.width + "%;height:" + o.height + "%;transform:translate(-50%,-50%) scale(.9);opacity:0;pointer-events:none;z-index:30}#" + o.id + "-flight img{width:100%;height:100%;object-fit:contain}").join("");
}
export function objectInteractionTimeline(objects = [], interactions = [], characters = [], sceneDuration = Infinity) {
  const byObject = new Map(objects.map(o => [o.id,o])), byCharacter = new Map(characters.map(c => [c.id,c])), parts = [];
  const owner = new Map(objects.map(object => [object.id, object.character]));
  const activeMarker = new Map(objects.map(object => [object.id, object.id]));
  const activeArm = new Map(objects.map(object => [object.id, object.arm]));
  const held = new Set();
  const ordered = interactions.filter(cue => ["pickup","release","place","handoff","throw"].includes(cue.type)).slice().sort((a,b) => Number(a.start ?? 0) - Number(b.start ?? 0));
  for (const cue of ordered) {
    const object = byObject.get(cue.object);
    if (!object) throw new Error("Object interaction references unknown object: " + cue.object);
    const actor = byCharacter.get(cue.actor);
    if (!actor || owner.get(object.id) !== actor.id) throw new Error("Object " + cue.type + " needs the current owning character as actor.");
    const start = Number(cue.start ?? 0), duration = Number(cue.duration ?? .8);
    const side = cue.arm === "left" || cue.arm === "right" ? cue.arm : activeArm.get(object.id);
    const markerId = activeMarker.get(object.id);
    if (!Number.isFinite(start) || !Number.isFinite(duration) || duration < .24 || start < actor.startAt || start + duration > Math.min(sceneDuration, actor.startAt + actor.duration) + .001) throw new Error("Invalid object interaction timing for " + object.id + ".");
    if (side !== activeArm.get(object.id)) throw new Error("Object " + object.id + " is currently anchored to " + activeArm.get(object.id) + " hand; cue must use the active hand.");
    if (!actor.arms?.[side]?.hand) throw new Error("Object " + cue.type + " needs a hand overlay on " + actor.id + " " + side + " arm.");
    if (cue.type === "pickup") {
      if (held.has(object.id)) throw new Error("Object " + object.id + " cannot be picked up while already held.");
      held.add(object.id);
      parts.push('tl.set("#' + object.id + '-flight",{opacity:0},' + start + ');');
      parts.push('tl.fromTo("#' + markerId + '",{opacity:0,scale:.72,rotation:-8},{opacity:1,scale:1,rotation:0,duration:' + Math.min(.28,duration-.18).toFixed(2) + ',ease:"back.out(1.4)"},' + start + ');');
    } else if (cue.type === "release" || cue.type === "place") {
      if (!held.has(object.id)) throw new Error("Object " + object.id + " cannot be released before pickup.");
      const landX = Number(cue.landX ?? actor.fromX + (actor.toX - actor.fromX) * Math.max(0, Math.min(1, (start + duration - actor.startAt) / Math.max(.001, actor.duration))));
      const landY = Number(cue.landY ?? actor.y ?? 55);
      if (![landX,landY].every(Number.isFinite) || [landX,landY].some(v => v < 0 || v > 100)) throw new Error("Object landing coordinates must be percentages from 0 to 100.");
      const dropX = Number(cue.fromX ?? actor.fromX + (actor.toX - actor.fromX) * Math.max(0, Math.min(1, (start - actor.startAt) / Math.max(.001, actor.duration))));
      const dropY = Number(cue.fromY ?? actor.y ?? 55);
      const midY = Math.max(0, Math.min(100, Math.min(dropY,landY) - Number(cue.arc ?? 5)));
      parts.push('tl.set("#' + object.id + '-flight",{left:"' + dropX.toFixed(2) + '%",top:"' + dropY.toFixed(2) + '%",opacity:1,scale:1,rotation:0},' + start + ');');
      parts.push('tl.to("#' + markerId + '",{opacity:0,duration:.12,ease:"sine.out"},' + start + ');');
      parts.push('tl.to("#' + object.id + '-flight",{left:"' + ((dropX+landX)/2).toFixed(2) + '%",top:"' + midY.toFixed(2) + '%",duration:' + (duration*.55).toFixed(2) + ',ease:"sine.out"},' + start + ');');
      parts.push('tl.to("#' + object.id + '-flight",{left:"' + landX.toFixed(2) + '%",top:"' + landY.toFixed(2) + '%",duration:' + (duration*.25).toFixed(2) + ',ease:"power2.in"},' + (start+duration*.55).toFixed(2) + ');');
      if (cue.bounce !== false) parts.push('tl.to("#' + object.id + '-flight",{top:"' + Math.max(0,landY-Number(cue.bounceHeight ?? 2)).toFixed(2) + '%",scale:.94,duration:' + (duration*.1).toFixed(2) + ',ease:"sine.out"},' + (start+duration*.8).toFixed(2) + ');tl.to("#' + object.id + '-flight",{top:"' + landY.toFixed(2) + '%",scale:1,duration:' + (duration*.1).toFixed(2) + ',ease:"bounce.out"},' + (start+duration*.9).toFixed(2) + ');');
      held.delete(object.id);
    } else {
      if (!held.has(object.id)) throw new Error("Object " + object.id + " cannot be handed off before pickup.");
      const target = byCharacter.get(cue.target);
      const targetSide = cue.targetArm === "left" ? "left" : "right";
      if (!target || target.id === actor.id || !target.arms?.[targetSide]?.hand) throw new Error("Object handoff needs a different target with an authored " + targetSide + " hand rig.");
      if (start < target.startAt || start + duration > Math.min(sceneDuration, target.startAt + target.duration) + .001) throw new Error("Object handoff must fit inside both characters visible windows.");
      const fromX = Number(cue.fromX ?? actor.fromX + (actor.toX - actor.fromX) * Math.max(0, Math.min(1, (start - actor.startAt) / Math.max(.001, actor.duration))));
      const toX = Number(cue.toX ?? target.fromX + (target.toX - target.fromX) * Math.max(0, Math.min(1, (start + duration - target.startAt) / Math.max(.001, target.duration))));
      const fromY = Number(cue.fromY ?? actor.y ?? 55), toY = Number(cue.toY ?? target.y ?? 55);
      if (![fromX,toX,fromY,toY].every(Number.isFinite) || [fromX,toX,fromY,toY].some(v => v < 0 || v > 100)) throw new Error("Object handoff coordinates must be percentages from 0 to 100.");
      const receiverId = object.id + "-handoff-" + target.id + "-" + targetSide;
      const isThrow = cue.type === "throw";
      const midY = Math.max(0, Math.min(100, Math.min(fromY,toY) - Number(cue.arc ?? (isThrow ? 18 : 8))));
      const spin = isThrow ? 180 : 12;
      parts.push('tl.set("#' + object.id + '-flight",{left:"' + fromX.toFixed(2) + '%",top:"' + fromY.toFixed(2) + '%",opacity:1,scale:.9},' + start + ');');
      parts.push('tl.to("#' + markerId + '",{opacity:0,duration:.12,ease:"sine.out"},' + start + ');');
      parts.push('tl.to("#' + object.id + '-flight",{left:"' + ((fromX+toX)/2).toFixed(2) + '%",top:"' + midY.toFixed(2) + '%",rotation:' + spin + ',duration:' + (duration/2).toFixed(2) + ',ease:"sine.inOut"},' + start + ');');
      parts.push('tl.to("#' + object.id + '-flight",{left:"' + toX.toFixed(2) + '%",top:"' + toY.toFixed(2) + '%",rotation:' + (isThrow ? 360 : 0) + ',scale:1,duration:' + (duration/2).toFixed(2) + ',ease:"sine.inOut"},' + (start+duration/2).toFixed(2) + ');');
      parts.push('tl.set("#' + object.id + '-flight",{opacity:0},' + (start+duration) + ');tl.set("#' + receiverId + '",{opacity:1,scale:1},' + (start+duration) + ');');
      owner.set(object.id,target.id); activeMarker.set(object.id,receiverId); activeArm.set(object.id,targetSide); held.add(object.id);
    }
    // Prop actions articulate the complete arm chain, not just the wrist.
    const actionPose = cue.type === "pickup" ? { shoulder: -9, elbow: -24, wrist: 12 } :
      cue.type === "place" ? { shoulder: 13, elbow: 28, wrist: -8 } :
      cue.type === "release" ? { shoulder: 7, elbow: 18, wrist: 18 } :
      cue.type === "throw" ? { shoulder: -24, elbow: -42, wrist: 30 } :
      { shoulder: -8, elbow: -18, wrist: 8 };
    const poseAt = start + Math.min(.16, duration * .2);
    const poseDuration = Math.max(.12, Math.min(.28, duration * .3));
    const armRoot = "#" + actor.id + "-arm-" + side;
    if (actor.arms[side].upper) {
      parts.push('tl.to("' + armRoot + '",{rotation:"+=' + actionPose.shoulder + '",duration:' + poseDuration.toFixed(2) + ',ease:"sine.out"},' + poseAt.toFixed(2) + ');');
      parts.push('tl.to("' + armRoot + '",{rotation:0,duration:.22,ease:"sine.inOut"},' + (start + duration - .22).toFixed(2) + ');');
    }
    if (actor.arms[side].forearm) {
      parts.push('tl.to("' + armRoot + '-forearm",{rotation:"+=' + actionPose.elbow + '",duration:' + poseDuration.toFixed(2) + ',ease:"sine.out"},' + poseAt.toFixed(2) + ');');
      parts.push('tl.to("' + armRoot + '-forearm",{rotation:0,duration:.22,ease:"sine.inOut"},' + (start + duration - .22).toFixed(2) + ');');
    }
    if (actor.arms[side].hand) {
      parts.push('tl.to("' + armRoot + '-hand",{rotation:"+=' + actionPose.wrist + '",duration:' + poseDuration.toFixed(2) + ',ease:"sine.out"},' + poseAt.toFixed(2) + ');');
      parts.push('tl.to("' + armRoot + '-hand",{rotation:0,duration:.22,ease:"sine.inOut"},' + (start + duration - .22).toFixed(2) + ');');
    }
    if (cue.type === "handoff" || cue.type === "throw") {
      const receiverRoot = "#" + cue.target + "-arm-" + (cue.targetArm === "left" ? "left" : "right");
      const receiver = byCharacter.get(cue.target);
      if (receiver?.arms?.[cue.targetArm === "left" ? "left" : "right"]?.upper)
        parts.push('tl.to("' + receiverRoot + '",{rotation:"+=-8",duration:.22,ease:"sine.out"},' + (start+duration-.22).toFixed(2) + ');');
      if (receiver?.arms?.[cue.targetArm === "left" ? "left" : "right"]?.forearm)
        parts.push('tl.to("' + receiverRoot + '-forearm",{rotation:"+=-18",duration:.22,ease:"sine.out"},' + (start+duration-.22).toFixed(2) + ');');
      parts.push('tl.to("' + receiverRoot + '-hand",{rotation:"+=10",duration:.22,ease:"sine.out"},' + (start+duration-.22).toFixed(2) + ');');
    }
  }
  return parts.join("");
}

export function interactionTimeline(characters = [], interactions = [], sceneDuration = Infinity) {
  const byId = new Map(characters.map(character => [character.id, character]));
  const parts = [];
  for (const cue of interactions) {
    const actor = byId.get(cue.actor);
    const target = byId.get(cue.target);
    const start = Number(cue.start ?? 0);
    const duration = Number(cue.duration ?? 0.8);
    const type = String(cue.type || "");
    if (!actor || !target) throw new Error("Interaction " + type + " needs valid actor and target character ids.");
    if (actor.id === target.id) throw new Error("Interaction actor and target must be different characters.");
    if (!Number.isFinite(start) || !Number.isFinite(duration) || start < 0 || duration < 0.24 || start + duration > sceneDuration + 0.001)
      throw new Error("Invalid interaction timing for " + actor.id + " -> " + target.id + ".");
    for (const character of [actor, target]) {
      const characterStart = Number(character.startAt ?? 0);
      const characterEnd = characterStart + Number(character.duration ?? sceneDuration);
      if (!Number.isFinite(characterStart) || !Number.isFinite(characterEnd) ||
          start < characterStart - 0.001 || start + duration > characterEnd + 0.001) {
        throw new Error("Interaction " + type + " must fit inside both characters visible windows: " + actor.id + " -> " + target.id + ".");
      }
    }
    const at = character => {
      const progress = Math.max(0, Math.min(1, (start - character.startAt) / Math.max(0.001, character.duration)));
      return character.fromX + (character.toX - character.fromX) * progress;
    };
    const actorX = at(actor), targetX = at(target);
    const direction = Math.sign(targetX - actorX) || 1;
    const span = Math.min(duration - 0.18, 0.65);
    if (type === "approach") {
      const travel = Math.max(0, (Math.abs(targetX - actorX) - 4) / 2);
      const actorShift = direction * travel;
      const targetShift = -direction * travel;
      parts.push('tl.to("#' + actor.id + '",{x:"' + (actorShift >= 0 ? "+=" : "-=") + Math.abs(actorShift).toFixed(2) + 'vw",rotation:' + (direction * 2).toFixed(1) + ',duration:' + span.toFixed(2) + ',ease:"power2.inOut"},' + start + ');');
      parts.push('tl.to("#' + target.id + '",{x:"' + (targetShift >= 0 ? "+=" : "-=") + Math.abs(targetShift).toFixed(2) + 'vw",rotation:' + (-direction * 2).toFixed(1) + ',duration:' + span.toFixed(2) + ',ease:"power2.inOut"},' + start + ');');
    } else if (type === "retreat") {
      const distance = Number(cue.distance ?? 7);
      if (!Number.isFinite(distance) || distance < 1 || distance > 30) throw new Error("Interaction retreat distance must be 1-30 for " + actor.id + ".");
      parts.push('tl.to("#' + actor.id + '",{x:"' + (-direction * distance >= 0 ? "+=" : "-=") + distance.toFixed(2) + 'vw",rotation:' + (-direction * 4).toFixed(1) + ',duration:' + span.toFixed(2) + ',ease:"power2.out"},' + start + ');');
    } else if (type === "face") {
      parts.push('tl.to("#' + actor.id + '",{rotation:' + (direction * 5).toFixed(1) + ',duration:' + span.toFixed(2) + ',ease:"sine.out"},' + start + ');');
    } else if (type === "reach") {
      parts.push('tl.to("#' + actor.id + '",{rotation:' + (direction * 7).toFixed(1) + ',y:"-=1.2vh",duration:' + span.toFixed(2) + ',ease:"sine.out",yoyo:true,repeat:1},' + start + ');');
      const armSide = cue.arm === "left" ? "left" : "right";
      if (actor.arms?.[armSide]) {
        parts.push('tl.to("#' + actor.id + '-arm-' + armSide + '",{rotation:"-=24",duration:' + span.toFixed(2) + ',ease:"sine.out",yoyo:true,repeat:1},' + start + ');');
        if (actor.arms[armSide].forearm) parts.push('tl.to("#' + actor.id + '-arm-' + armSide + '-forearm",{rotation:"+=34",duration:' + span.toFixed(2) + ',ease:"sine.out",yoyo:true,repeat:1},' + start + ');');
      }
    } else if (type === "handshake") {
      const actorSide = cue.arm === "left" ? "left" : "right";
      const targetSide = cue.targetArm === "left" ? "left" : "right";
      const actorArm = actor.arms?.[actorSide];
      const targetArm = target.arms?.[targetSide];
      if (!actorArm || !targetArm) throw new Error("Interaction handshake needs arm overlays on both " + actor.id + " and " + target.id + ".");
      const reach = direction * 18;
      for (const [character, side, sign] of [[actor, actorSide, 1], [target, targetSide, -1]]) {
        const arm = character.arms[side];
        parts.push('tl.to("#' + character.id + '-arm-' + side + '",{rotation:"+=' + (reach * sign).toFixed(1) + '",duration:' + span.toFixed(2) + ',ease:"sine.inOut"},' + start + ');');
        if (arm.forearm) parts.push('tl.to("#' + character.id + '-arm-' + side + '-forearm",{rotation:"+=' + (-direction * 26 * sign).toFixed(1) + '",duration:' + span.toFixed(2) + ',ease:"sine.inOut"},' + start + ');');
        if (arm.hand) parts.push('tl.to("#' + character.id + '-arm-' + side + '-hand",{rotation:"+=' + (direction * 8 * sign).toFixed(1) + '",duration:' + span.toFixed(2) + ',ease:"sine.inOut"},' + start + ');');
        parts.push('tl.to("#' + character.id + '",{rotation:' + (direction * sign * 2).toFixed(1) + ',y:"-=0.35vh",duration:' + span.toFixed(2) + ',ease:"sine.inOut"},' + start + ');');
      }
      const settle = start + span;
      for (const [character, side] of [[actor, actorSide], [target, targetSide]]) {
        parts.push('tl.to("#' + character.id + '-arm-' + side + '",{rotation:0,duration:.18,ease:"sine.inOut"},' + settle + ');');
        if (character.arms[side].forearm) parts.push('tl.to("#' + character.id + '-arm-' + side + '-forearm",{rotation:0,duration:.18,ease:"sine.inOut"},' + settle + ');');
        if (character.arms[side].hand) parts.push('tl.to("#' + character.id + '-arm-' + side + '-hand",{rotation:0,duration:.18,ease:"sine.inOut"},' + settle + ');');
        parts.push('tl.to("#' + character.id + '",{rotation:0,y:0,duration:.18,ease:"sine.inOut"},' + settle + ');');
      }
    } else if (type === "wave" || type === "point") {
      const armSide = cue.arm === "left" ? "left" : "right";
      if (!actor.arms?.[armSide]) throw new Error("Interaction " + type + " needs the " + armSide + " arm overlay on " + actor.id + ".");
      const delta = type === "wave" ? 28 : direction * 38;
      parts.push('tl.to("#' + actor.id + '-arm-' + armSide + '",{rotation:"+=' + delta.toFixed(1) + '",duration:' + Math.min(span, 0.35).toFixed(2) + ',ease:"sine.inOut",yoyo:true,repeat:' + (type === "wave" ? 3 : 1) + '},' + start + ');');
      if (actor.arms[armSide].forearm) {
        const elbowDelta = type === "wave" ? -32 : 18;
        parts.push('tl.to("#' + actor.id + '-arm-' + armSide + '-forearm",{rotation:"+=' + elbowDelta + '",duration:' + Math.min(span, 0.35).toFixed(2) + ',ease:"sine.inOut",yoyo:true,repeat:' + (type === "wave" ? 3 : 1) + '},' + start + ');');
      }
      if (actor.arms[armSide].hand) {
        const wristDelta = type === "wave" ? 24 : -12;
        parts.push('tl.to("#' + actor.id + '-arm-' + armSide + '-hand",{rotation:"+=' + wristDelta + '",duration:' + Math.min(span, 0.25).toFixed(2) + ',ease:"sine.inOut",yoyo:true,repeat:' + (type === "wave" ? 3 : 1) + '},' + start + ');');
      }
    } else if (type === "recoil") {
      const distance = Number(cue.distance ?? 5);
      if (!Number.isFinite(distance) || distance < 1 || distance > 30) throw new Error("Interaction recoil distance must be 1-30 for " + actor.id + ".");
      parts.push('tl.to("#' + actor.id + '",{x:"' + (-direction * distance >= 0 ? "+=" : "-=") + distance.toFixed(2) + 'vw",rotation:' + (-direction * 6).toFixed(1) + ',y:"-=1.4vh",duration:' + span.toFixed(2) + ',ease:"power2.out"},' + start + ');');
    } else {
      throw new Error("Unsupported interaction type: " + type);
    }
    if (type === "approach") {
      parts.push('tl.to("#' + actor.id + '",{rotation:0,duration:.22,ease:"sine.inOut"},' + (start + span) + ');');
      parts.push('tl.to("#' + target.id + '",{rotation:0,duration:.22,ease:"sine.inOut"},' + (start + span) + ');');
    }
  }
  return parts.join("");
}

export function characterTimeline(characters, dialogues = [], sceneStart = 0, sceneDuration = Infinity) {
  return characters.map(c => {
    const frameDuration = 1 / c.fps;
    const steps = Math.max(1, Math.ceil(c.duration * c.fps));
    let script = 'tl.set("#' + c.id + '",{left:"' + c.fromX + '%"},' + c.startAt + ');';
    script += 'tl.to("#' + c.id + '",{left:"' + c.toX + '%",duration:' + c.duration + ',ease:"none"},' + c.startAt + ');';
    for (const side of Object.keys(c.arms || {})) {
      script += 'tl.set("#' + c.id + '-arm-' + side + '",{opacity:1},' + c.startAt + ');';
      script += 'tl.set("#' + c.id + '-arm-' + side + '",{opacity:0},' + (c.startAt + c.duration) + ');';
    }
    for (let step = 0; step < steps; step++) {
      const active = step % c.frames.length;
      for (let frame = 0; frame < c.frames.length; frame++)
        script += 'tl.set("#' + c.id + '-frame-' + frame + '",{opacity:' + (frame === active ? 1 : 0) + '},' + (c.startAt + step * frameDuration) + ');';
    }
    script += dialogueBodyActionTimeline(c, dialogues, sceneStart, sceneDuration);
    script += listenerReactionTimeline(c, characters, dialogues, sceneStart, sceneDuration);
    if (c.motion === "turn") script += 'tl.to("#' + c.id + '",{rotation:12,duration:.35,yoyo:true,repeat:1},' + c.startAt + ');';
    if (c.motion === "gesture") script += 'tl.to("#' + c.id + '",{y:"-=2%",duration:.25,yoyo:true,repeat:3},' + c.startAt + ');';
    if (c.motion === "fall") script += 'tl.to("#' + c.id + '",{rotation:90,duration:.6,ease:"power2.in"},' + c.startAt + ');';
    if (c.mouth) {
      script += 'tl.set("#' + c.id + '-mouth-closed",{opacity:0},0);tl.set("#' + c.id + '-mouth-open",{opacity:0},0);';
      script += 'tl.set("#' + c.id + '-mouth-closed",{opacity:1},' + c.startAt + ');tl.set("#' + c.id + '-mouth-open",{opacity:0},' + c.startAt + ');';
      for (const interval of characterDialogueIntervals(c, dialogues, sceneStart, sceneDuration)) {
        const activeStart = interval.start;
        const activeEnd = interval.end;
        const activity = Array.isArray(interval.dialogue.mouthActivity) ? interval.dialogue.mouthActivity : [];
        const dialogueStart = Number(interval.dialogue.start) - sceneStart;
        const priorEvents = activity.filter(event => dialogueStart + Number(event.time || 0) <= activeStart);
        const initialOpen = priorEvents.length ? Boolean(priorEvents[priorEvents.length - 1].open) : false;
        script += 'tl.set("#' + c.id + '-mouth-closed",{opacity:' + (initialOpen ? 0 : 1) + '},' + activeStart + ');tl.set("#' + c.id + '-mouth-open",{opacity:' + (initialOpen ? 1 : 0) + '},' + activeStart + ');';
        for (const event of activity) {
          const at = dialogueStart + Number(event.time || 0);
          if (!Number.isFinite(at) || at <= activeStart || at >= activeEnd) continue;
          const closedOpacity = event.open ? 0 : 1;
          const openOpacity = event.open ? 1 : 0;
          script += 'tl.set("#' + c.id + '-mouth-closed",{opacity:' + closedOpacity + '} ,' + at + ');tl.set("#' + c.id + '-mouth-open",{opacity:' + openOpacity + '} ,' + at + ');';
        }
        script += 'tl.set("#' + c.id + '-mouth-closed",{opacity:1},' + activeEnd + ');tl.set("#' + c.id + '-mouth-open",{opacity:0},' + activeEnd + ');';
      }
      script += 'tl.set("#' + c.id + '-mouth-closed",{opacity:0},' + (c.startAt + c.duration) + ');tl.set("#' + c.id + '-mouth-open",{opacity:0},' + (c.startAt + c.duration) + ');';
    }
    return script;
  }).join("");
}

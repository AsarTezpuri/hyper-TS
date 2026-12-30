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
    return { id, frames: copied, motion, fps, fromX, toX, y, width, height, startAt, duration, flipX: Boolean(c.flipX) };
  });
}

export function characterStyles(characters) {
  return characters.map(c => "#" + c.id + "{position:absolute;left:0;top:" + c.y + "%;width:" + c.width + "%;height:" + c.height + "%;transform:translate(-50%,-50%);pointer-events:none}#" + c.id + " img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transform:scaleX(" + (c.flipX ? -1 : 1) + ")}").join("");
}

export function characterMarkup(characters) {
  return characters.map(c => '<div id="' + c.id + '">' + c.frames.map((frame, i) => '<img id="' + c.id + '-frame-' + i + '" src="' + frame + '"/>').join("") + '</div>').join("");
}

export function characterTimeline(characters) {
  return characters.map(c => {
    const frameDuration = 1 / c.fps;
    const steps = Math.max(1, Math.ceil(c.duration * c.fps));
    let script = 'tl.set("#' + c.id + '",{left:"' + c.fromX + '%"},' + c.startAt + ');';
    script += 'tl.to("#' + c.id + '",{left:"' + c.toX + '%",duration:' + c.duration + ',ease:"none"},' + c.startAt + ');';
    for (let step = 0; step < steps; step++) {
      const active = step % c.frames.length;
      for (let frame = 0; frame < c.frames.length; frame++)
        script += 'tl.set("#' + c.id + '-frame-' + frame + '",{opacity:' + (frame === active ? 1 : 0) + '},' + (c.startAt + step * frameDuration) + ');';
    }
    if (c.motion === "turn") script += 'tl.to("#' + c.id + '",{rotation:12,duration:.35,yoyo:true,repeat:1},' + c.startAt + ');';
    if (c.motion === "gesture") script += 'tl.to("#' + c.id + '",{y:"-=2%",duration:.25,yoyo:true,repeat:3},' + c.startAt + ');';
    if (c.motion === "fall") script += 'tl.to("#' + c.id + '",{rotation:90,duration:.6,ease:"power2.in"},' + c.startAt + ');';
    return script;
  }).join("");
}

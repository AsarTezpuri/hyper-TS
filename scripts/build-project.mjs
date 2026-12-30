import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await readFile(path.join(repo, "story.json"), "utf8"));
const width = manifest.project.width;
const height = manifest.project.height;
const fps = manifest.project.fps;
if (!Array.isArray(manifest.scenes) || manifest.scenes.length !== 3) throw new Error("Smoke test expects exactly three scenes.");
for (const scene of manifest.scenes) {
  if (!/^[a-z0-9-]+$/.test(scene.id) || !(scene.duration > 0)) throw new Error("Invalid scene definition: " + scene.id);
}
const totalDuration = manifest.scenes.reduce((sum, scene) => sum + scene.duration, 0);
const out = path.join(repo, "render-project");
rmSync(out, { recursive: true, force: true });
execFileSync("npx", ["--yes", "hyperframes@0.10.82", "init", out, "--skip-skills", "--non-interactive", "--resolution", "landscape"], { cwd: repo, stdio: "inherit" });

const assetDir = path.join(out, "assets");
const compositionDir = path.join(out, "compositions");
mkdirSync(assetDir, { recursive: true });
mkdirSync(compositionDir, { recursive: true });

function esc(value) {
  return String(value).replace(/[&<>"']/g, function (ch) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
  });
}
function svg(scene) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">' +
    '<defs><linearGradient id="sky" x2="1" y2="1"><stop stop-color="' + scene.startColor + '"/><stop offset="1" stop-color="' + scene.endColor + '"/></linearGradient></defs>' +
    '<rect width="' + width + '" height="' + height + '" fill="url(#sky)"/>' +
    '<circle cx="1480" cy="260" r="118" fill="' + scene.accent + '" opacity=".85"/>' +
    '<path d="M0 760 Q350 470 720 760 T1440 700 T1920 650 V1080 H0Z" fill="#0a1726" opacity=".45"/>' +
    '<path d="M0 880 Q420 600 900 850 T1920 790 V1080 H0Z" fill="#07131e" opacity=".48"/>' +
    '<path d="M0 970 Q520 760 1000 940 T1920 900 V1080 H0Z" fill="#050d16" opacity=".42"/></svg>';
}
function sceneHtml(scene) {
  const cameraX = scene.camera === "left" ? "-2.5%" : scene.camera === "right" ? "2.5%" : "0%";
  const id = scene.id;
  return '<template><style>' +
    '#root{position:absolute;inset:0;overflow:hidden;background:' + scene.startColor + ';color:#fff;font-family:Inter,Arial,sans-serif}' +
    '#' + id + '-bg{position:absolute;inset:-3%;width:106%;height:106%;object-fit:cover}' +
    '#' + id + '-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.52),rgba(0,0,0,.04) 85%),linear-gradient(0deg,rgba(0,0,0,.35),transparent 60%)}' +
    '#' + id + '-copy{position:absolute;left:11%;top:29%;width:78%}' +
    '#' + id + '-eyebrow{color:' + scene.accent + ';font-size:24px;letter-spacing:7px;font-weight:700;margin-bottom:28px}' +
    '#' + id + '-title{font-size:94px;line-height:1.04;font-weight:800;letter-spacing:-3px;margin:0 0 22px}' +
    '#' + id + '-subtitle{font-size:38px;line-height:1.3;color:#e7edf3;margin:0}' +
    '#' + id + '-rule{width:140px;height:6px;background:' + scene.accent + ';margin-top:42px;transform-origin:left center}' +
    '</style><div id="root" data-composition-id="' + id + '" data-width="' + width + '" data-height="' + height + '">' +
    '<img id="' + id + '-bg" src="assets/' + id + '.svg"/><div id="' + id + '-shade"></div>' +
    '<div id="' + id + '-copy"><div id="' + id + '-eyebrow">' + esc(scene.eyebrow) + '</div>' +
    '<h1 id="' + id + '-title">' + esc(scene.title) + '</h1><p id="' + id + '-subtitle">' + esc(scene.subtitle) + '</p>' +
    '<div id="' + id + '-rule"></div></div></div><script>' +
    'const tl=gsap.timeline({paused:true});' +
    'tl.fromTo("#' + id + '-bg",{scale:1.02,x:"0%"},{scale:1.12,x:"' + cameraX + '",duration:' + scene.duration + ',ease:"none"},0);' +
    'tl.fromTo("#' + id + '-eyebrow",{opacity:0,y:24},{opacity:1,y:0,duration:.8,ease:"power3.out"},.35);' +
    'tl.fromTo("#' + id + '-title",{opacity:0,y:42,filter:"blur(10px)"},{opacity:1,y:0,filter:"blur(0px)",duration:1.1,ease:"power3.out"},.8);' +
    'tl.fromTo("#' + id + '-subtitle",{opacity:0,y:24},{opacity:1,y:0,duration:.9,ease:"power2.out"},1.7);' +
    'tl.fromTo("#' + id + '-rule",{scaleX:0},{scaleX:1,duration:.9,ease:"power2.out"},2.5);' +
    'window.__timelines["' + id + '"]=tl;</script></template>';
}

let cursor = 0;
const hosts = [];
for (const scene of manifest.scenes) {
  writeFileSync(path.join(assetDir, scene.id + ".svg"), svg(scene));
  writeFileSync(path.join(compositionDir, scene.id + ".html"), sceneHtml(scene));
  hosts.push('<div id="' + scene.id + '" data-composition-id="' + scene.id + '" data-composition-src="compositions/' + scene.id + '.html" data-start="' + cursor + '" data-duration="' + scene.duration + '" data-track-index="1" data-width="' + width + '" data-height="' + height + '"></div>');
  cursor += scene.duration;
}
const rootHtml = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + esc(manifest.project.title) + '</title></head><body>' +
  '<div id="root" data-composition-id="main" data-start="0" data-duration="' + totalDuration + '" data-width="' + width + '" data-height="' + height + '">' +
  hosts.join("\n") +
  '<audio id="music-bed" class="clip" src="assets/music-bed.mp3" data-start="0" data-duration="' + totalDuration + '" data-track-index="2" data-volume="0.12"></audio>' +
  '</div><script>window.__timelines["main"]=gsap.timeline({paused:true});</script></body></html>';
writeFileSync(path.join(out, "index.html"), rootHtml);
execFileSync("ffmpeg", ["-y", "-f", "lavfi", "-i", "sine=frequency=196:sample_rate=44100", "-t", String(totalDuration), "-af", "volume=0.08,afade=t=in:st=0:d=1,afade=t=out:st=" + Math.max(0, totalDuration - 2) + ":d=2", "-codec:a", "libmp3lame", "-b:a", "96k", path.join(assetDir, "music-bed.mp3")], { stdio: "inherit" });
writeFileSync(path.join(out, "experiment-manifest.json"), JSON.stringify({ title: manifest.project.title, width, height, fps, duration: totalDuration, scenes: manifest.scenes.map(function (s) { return { id: s.id, duration: s.duration }; }) }, null, 2));
console.log("Built " + manifest.scenes.length + " scenes (" + totalDuration + "s) in " + out);

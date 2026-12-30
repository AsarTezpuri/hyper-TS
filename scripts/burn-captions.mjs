import { execFileSync } from "node:child_process";
import { readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await readFile(path.join(repo, "render-project", "experiment-manifest.json"), "utf8"));
const video = path.join(repo, "artifacts", "hyper-ts-demo.mp4");
const temporary = path.join(repo, "artifacts", "hyper-ts-captioned.mp4");
const srt = path.join(repo, "artifacts", "dialogues.srt");
const stamp = (seconds) => {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const milli = ms % 1000;
  return [h, m, s].map(v => String(v).padStart(2, "0")).join(":") + "," + String(milli).padStart(3, "0");
};
const clips = manifest.audio?.dialogues || [];
const lines = [];
for (const [i, clip] of clips.entries()) {
  const start = Number(clip.start);
  const end = start + Number(clip.duration);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end > manifest.duration + 0.05) {
    throw new Error("Dialogue timing is outside project timeline: " + clip.id);
  }
  lines.push(String(i + 1), stamp(start) + " --> " + stamp(end), clip.speaker + ": " + clip.text, "");
}
await writeFile(srt, lines.join("\n"), "utf8");
if (!clips.length) {
  console.log("No dialogue captions to burn.");
} else {
  const style = "FontName=DejaVu Sans,FontSize=" + (manifest.height > manifest.width ? 24 : 20) +
    ",PrimaryColour=&H00FFFFFF,OutlineColour=&H00101010,BorderStyle=3,BackColour=&HC9000000,Outline=1,Shadow=0,Alignment=2,MarginV=" +
    (manifest.height > manifest.width ? 100 : 55);
  execFileSync("ffmpeg", ["-y", "-i", video, "-vf", "subtitles=" + srt + ":force_style='" + style + "'",
    "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-pix_fmt", "yuv420p",
    "-c:a", "copy", "-movflags", "+faststart", temporary], { stdio: "inherit" });
  await rename(temporary, video);
  console.log("Burned " + clips.length + " captions at exact dialogue clip timings with high-contrast background.");
}

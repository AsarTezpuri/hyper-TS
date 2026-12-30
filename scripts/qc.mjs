import { execFileSync } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const video = path.join(repo, "artifacts", "hyper-ts-demo.mp4");
const reportPath = path.join(repo, "artifacts", "qc-report.json");
mkdirSync(path.dirname(reportPath), { recursive: true });
const expected = JSON.parse(await readFile(path.join(repo, "render-project", "experiment-manifest.json"), "utf8"));
const bytes = statSync(video).size;
const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration,size:stream=codec_type,codec_name,width,height", "-of", "json", video], { encoding: "utf8" }));
const streams = probe.streams || [];
const videoStream = streams.find((s) => s.codec_type === "video");
const audioStream = streams.find((s) => s.codec_type === "audio");
const actualDuration = Number(probe.format && probe.format.duration || 0);
const dialogueExpected = expected.audio && expected.audio.dialogues || [];
const dialogueAssetsPresent = dialogueExpected.every((clip) => statSync(path.join(repo, "render-project", "assets", "dialogue", clip.file)).size > 1000);
const captionsText = await readFile(path.join(repo, "artifacts", "dialogues.srt"), "utf8").catch(() => "");
const captionEntries = captionsText.split("\n\n").filter(block => block.includes(" --> "));
const captionsMatchDialogue = captionEntries.length === dialogueExpected.length;
const dialogueTimingsValid = dialogueExpected.every(clip => Number(clip.start) >= 0 && Number(clip.duration) > 0 && Number(clip.start) + Number(clip.duration) <= expected.duration + 0.05);
const checks = {
  fileExistsAndNonEmpty: bytes > 10000,
  videoStreamPresent: Boolean(videoStream),
  audioModeMatchesExpected: expected.audio && expected.audio.mode === "visual-only" ? !audioStream : Boolean(audioStream),
  dialogueAssetsPresent,
  captionsMatchDialogue,
  dialogueTimingsValid,
  dimensionsMatch: videoStream && videoStream.width === expected.width && videoStream.height === expected.height,
  durationWithinOneSecond: Math.abs(actualDuration - expected.duration) <= 1
};
const report = {
  ok: Object.values(checks).every(Boolean),
  expected: { duration: expected.duration, width: expected.width, height: expected.height },
  actual: { bytes, duration: actualDuration, videoCodec: videoStream && videoStream.codec_name || null, audioCodec: audioStream && audioStream.codec_name || null, audioStreamPresent: Boolean(audioStream), audioMode: expected.audio && expected.audio.mode || "unspecified", width: videoStream && videoStream.width || null, height: videoStream && videoStream.height || null },
  checks
};
writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (!report.ok) process.exit(1);

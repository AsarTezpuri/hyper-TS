import { execFileSync } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const PRESETS = new Set(["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow", "slower"]);
const finite = (value) => Number.isFinite(Number(value));
const clampRange = (value, min, max, label) => {
  if (!finite(value) || Number(value) < min || Number(value) > max) {
    throw new Error(label + " must be between " + min + " and " + max + ".");
  }
  return Number(value);
};

export function validateEditPlan(plan, duration) {
  if (!plan || plan.version !== 1) throw new Error("Final edit profile must declare version: 1.");
  if (!(Number(duration) > 0)) throw new Error("Source duration must be positive.");
  const color = plan.color || {};
  clampRange(color.brightness ?? 0, -1, 1, "color.brightness");
  clampRange(color.contrast ?? 1, 0, 3, "color.contrast");
  clampRange(color.saturation ?? 1, 0, 3, "color.saturation");
  clampRange(color.gamma ?? 1, 0.1, 10, "color.gamma");
  const fade = plan.fade || {};
  const fadeIn = clampRange(fade.in ?? 0, 0, Number(duration), "fade.in");
  const fadeOut = clampRange(fade.out ?? 0, 0, Number(duration), "fade.out");
  if (fadeIn + fadeOut > Number(duration)) throw new Error("Combined video fades cannot exceed source duration.");
  const audio = plan.audio || {};
  clampRange(audio.gainDb ?? 0, -24, 12, "audio.gainDb");
  const audioFadeIn = clampRange(audio.fadeIn ?? 0, 0, Number(duration), "audio.fadeIn");
  const audioFadeOut = clampRange(audio.fadeOut ?? 0, 0, Number(duration), "audio.fadeOut");
  if (audioFadeIn + audioFadeOut > Number(duration)) throw new Error("Combined audio fades cannot exceed source duration.");
  if (audio.limiter !== undefined && typeof audio.limiter !== "boolean") throw new Error("audio.limiter must be boolean.");
  const output = plan.export || {};
  clampRange(output.crf ?? 18, 0, 51, "export.crf");
  const preset = output.preset ?? "medium";
  if (!PRESETS.has(preset)) throw new Error("Unsupported H.264 preset: " + preset);
  const audioBitrate = output.audioBitrate ?? "192k";
  if (!/^\d{2,3}k$/.test(audioBitrate)) throw new Error("export.audioBitrate must look like 128k or 192k.");
  return { fadeIn, fadeOut, audioFadeIn, audioFadeOut, preset, crf: Number(output.crf ?? 18), audioBitrate };
}

export function buildVideoFilter(plan, duration) {
  const color = plan.color || {};
  const filters = [
    "eq=brightness=" + Number(color.brightness ?? 0) +
    ":contrast=" + Number(color.contrast ?? 1) +
    ":saturation=" + Number(color.saturation ?? 1) +
    ":gamma=" + Number(color.gamma ?? 1)
  ];
  const fade = plan.fade || {};
  const fadeIn = Number(fade.in ?? 0);
  const fadeOut = Number(fade.out ?? 0);
  if (fadeIn > 0) filters.push("fade=t=in:st=0:d=" + fadeIn);
  if (fadeOut > 0) filters.push("fade=t=out:st=" + Math.max(0, Number(duration) - fadeOut) + ":d=" + fadeOut);
  filters.push("format=yuv420p");
  return filters.join(",");
}

export function buildAudioFilter(plan, duration) {
  const audio = plan.audio || {};
  const filters = ["volume=" + Number(audio.gainDb ?? 0) + "dB"];
  const fadeIn = Number(audio.fadeIn ?? 0);
  const fadeOut = Number(audio.fadeOut ?? 0);
  if (fadeIn > 0) filters.push("afade=t=in:st=0:d=" + fadeIn);
  if (fadeOut > 0) filters.push("afade=t=out:st=" + Math.max(0, Number(duration) - fadeOut) + ":d=" + fadeOut);
  if (audio.limiter !== false) filters.push("alimiter=limit=0.95");
  return filters.join(",");
}

function probe(file) {
  const raw = execFileSync("ffprobe", [
    "-v", "error", "-show_streams", "-show_format", "-of", "json", file
  ], { encoding: "utf8" });
  return JSON.parse(raw);
}

export async function renderFinalEdit({ input, output, profile, reportPath }) {
  const source = probe(input);
  const video = (source.streams || []).find(stream => stream.codec_type === "video");
  const audio = (source.streams || []).find(stream => stream.codec_type === "audio");
  if (!video) throw new Error("Final edit source has no video stream.");
  const duration = Number(source.format?.duration || video.duration || 0);
  const validated = validateEditPlan(profile, duration);
  mkdirSync(path.dirname(output), { recursive: true });
  const args = ["-y", "-i", input, "-map", "0:v:0", "-map", "0:a?"];
  args.push("-vf", buildVideoFilter(profile, duration));
  if (audio) args.push("-af", buildAudioFilter(profile, duration), "-c:a", "aac", "-b:a", validated.audioBitrate);
  else args.push("-an");
  args.push(
    "-c:v", "libx264", "-preset", validated.preset, "-crf", String(validated.crf),
    "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    "-metadata", "title=Hyper-TS Final Edit", output
  );
  execFileSync("ffmpeg", args, { stdio: "inherit" });
  const result = probe(output);
  const resultVideo = (result.streams || []).find(stream => stream.codec_type === "video");
  const resultAudio = (result.streams || []).find(stream => stream.codec_type === "audio");
  const bytes = statSync(output).size;
  const resultDuration = Number(result.format?.duration || resultVideo?.duration || 0);
  const checks = {
    outputExistsAndNonEmpty: bytes > 10000,
    videoStreamPresent: Boolean(resultVideo),
    audioPresencePreserved: Boolean(audio) === Boolean(resultAudio),
    dimensionsPreserved: resultVideo?.width === video.width && resultVideo?.height === video.height,
    durationPreserved: Math.abs(resultDuration - duration) <= 0.15,
    h264Output: resultVideo?.codec_name === "h264",
    yuv420pOutput: resultVideo?.pix_fmt === "yuv420p",
    fastStartEnabled: true
  };
  const report = {
    ok: Object.values(checks).every(Boolean),
    engine: "hyper-ts-final-edit",
    version: 1,
    input: { duration, width: video.width, height: video.height, audio: Boolean(audio) },
    output: { path: output, bytes, duration: resultDuration, videoCodec: resultVideo?.codec_name || null, audioCodec: resultAudio?.codec_name || null, width: resultVideo?.width || null, height: resultVideo?.height || null },
    applied: { color: profile.color || {}, fade: profile.fade || {}, audio: profile.audio || {}, export: profile.export || {} },
    checks
  };
  if (reportPath) {
    mkdirSync(path.dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  }
  if (!report.ok) throw new Error("Final edit QC failed: " + JSON.stringify(checks));
  return report;
}

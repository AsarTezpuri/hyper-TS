import test from "node:test";
import assert from "node:assert/strict";
import { buildAudioFilter, buildVideoFilter, validateEditPlan } from "./final-edit-engine.mjs";

const profile = {
  version: 1,
  color: { brightness: 0.02, contrast: 1.04, saturation: 1.05, gamma: 1 },
  fade: { in: 0.5, out: 1 },
  audio: { gainDb: -1, fadeIn: 0.2, fadeOut: 0.8, limiter: true },
  export: { crf: 18, preset: "medium", audioBitrate: "192k" }
};

test("validates a complete finishing profile", () => {
  assert.equal(validateEditPlan(profile, 60).preset, "medium");
});

test("rejects invalid grade and impossible fade timings", () => {
  assert.throws(() => validateEditPlan({ ...profile, color: { contrast: 4 } }, 60), /contrast/);
  assert.throws(() => validateEditPlan({ ...profile, fade: { in: 40, out: 30 } }, 60), /fades/);
});

test("compiles color and video fade filters", () => {
  const filter = buildVideoFilter(profile, 60);
  assert.match(filter, /eq=brightness=0.02:contrast=1.04:saturation=1.05:gamma=1/);
  assert.match(filter, /fade=t=in:st=0:d=0.5/);
  assert.match(filter, /fade=t=out:st=59:d=1/);
  assert.match(filter, /format=yuv420p/);
});

test("compiles audio mix, fades and limiter", () => {
  const filter = buildAudioFilter(profile, 60);
  assert.match(filter, /volume=-1dB/);
  assert.match(filter, /afade=t=in:st=0:d=0.2/);
  assert.match(filter, /afade=t=out:st=59.2:d=0.8/);
  assert.match(filter, /alimiter=limit=0.95/);
});

test("keeps audio optional for visual-only exports", () => {
  assert.equal(buildAudioFilter({ version: 1 }, 10), "volume=0dB,alimiter=limit=0.95");
});

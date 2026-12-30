import test from "node:test";
import assert from "node:assert/strict";
import { analyzePcm16le } from "./audio-mouth-analysis.mjs";

test("PCM analysis opens on speech energy and closes after sustained silence", () => {
  const sampleRate = 16000;
  const samples = new Int16Array(sampleRate);
  for (let i = sampleRate * 0.2; i < sampleRate * 0.6; i++) {
    samples[i] = Math.round(Math.sin(2 * Math.PI * 220 * i / sampleRate) * 9000);
  }
  const pcm = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) pcm.writeInt16LE(samples[i], i * 2);
  const changes = analyzePcm16le(pcm, { sampleRate, frameMs: 40, minOpenMs: 80 });
  assert.equal(changes[0].open, true);
  assert.ok(changes[0].time >= 0.16 && changes[0].time <= 0.24);
  assert.equal(changes.at(-1).open, false);
  assert.ok(changes.at(-1).time >= 0.56 && changes.at(-1).time <= 0.68);
});

test("PCM analysis rejects malformed sample buffers", () => {
  assert.throws(() => analyzePcm16le(Buffer.alloc(0)), /non-empty/);
  assert.throws(() => analyzePcm16le(Buffer.from([1, 2, 3])), /16-bit/);
});

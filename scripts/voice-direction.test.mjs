import test from "node:test";
import assert from "node:assert/strict";
import { attachSceneContext, mapVoiceDirections, resolveSpeakerVoice } from "./voice-direction.mjs";

const line = { id: "line-1" };
const direction = { id: "line-1", emotion: "curious", intensity: "moderate", pace: "measured", pitch: "natural", style: "Warm, curious, gently inquisitive.", expression: "" };

test("maps exactly one valid direction to every dialogue", () => {
  assert.equal(mapVoiceDirections([line], [direction]).get("line-1").emotion, "curious");
});
test("rejects missing, duplicate and unknown dialogue directions", () => {
  assert.throws(() => mapVoiceDirections([line], []), /omitted/);
  assert.throws(() => mapVoiceDirections([line], [direction, direction]), /duplicate/);
  assert.throws(() => mapVoiceDirections([line], [{ ...direction, id: "other" }]), /unknown/);
});
test("rejects unsupported expression and malformed delivery controls", () => {
  assert.throws(() => mapVoiceDirections([line], [{ ...direction, expression: "<scream>" }]), /Unsupported expression/);
  assert.throws(() => mapVoiceDirections([line], [{ ...direction, pace: "warp" }]), /Invalid pace/);
});
test("attaches the scene active at each dialogue cue time", () => {
  const mapped = attachSceneContext([{ id: "a", speaker: "X", text: "Hi", start: 6 }], [
    { id: "s1", duration: 5, title: "Start" }, { id: "s2", duration: 5, title: "Turn" }
  ]);
  assert.equal(mapped[0].scene.id, "s2");
});

test("resolves voice names from character profile objects and legacy strings", () => {
  assert.equal(resolveSpeakerVoice({ speaker: "Hare" }, { Hare: { voice: "Puck" } }), "Puck");
  assert.equal(resolveSpeakerVoice({ speaker: "Tortoise" }, { Tortoise: "Charon" }), "Charon");
  assert.equal(resolveSpeakerVoice({ speaker: "Hare", voice: "Kore" }, { Hare: { voice: "Puck" } }), "Kore");
  assert.throws(() => resolveSpeakerVoice({ speaker: "Missing" }, {}), /No valid Gemini voice/);
});

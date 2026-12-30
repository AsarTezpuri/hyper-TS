import test from "node:test";
import assert from "node:assert/strict";
import { inferCamera, cameraFor, applyCameraTimeline } from "./camera-direction-core.mjs";

test("panic scene selects a fast zoom that completes before scene end", () => {
  const camera = cameraFor({ id: "panic", title: "Hare wakes in panic", duration: 7.5 });
  assert.equal(camera.move, "fast-zoom-in");
  assert.equal(camera.speed, "fast");
  assert.ok(camera.moveDuration < camera.duration);
  assert.equal(camera.transformOrigin, "50% 50%");
});

test("quiet reflective scene selects a slow zoom-out", () => {
  const camera = cameraFor({ id: "ending", title: "A quiet lesson", duration: 8 });
  assert.equal(camera.move, "slow-zoom-out");
  assert.equal(camera.moveDuration, 8);
});

test("explicit camera override wins over inferred direction", () => {
  const camera = cameraFor({ id: "custom", title: "panic", duration: 5, camera: { move: "pan-up", speed: "fast", moveDuration: 0.8 } });
  assert.equal(camera.move, "pan-up");
  assert.equal(camera.moveDuration, 0.8);
  assert.equal(camera.transformOrigin, "50% 50%");
});

test("slow pan aliases in story manifests normalize to supported pan moves", () => {
  for (const direction of ["left", "right", "up", "down"]) {
    const camera = cameraFor({ id: "pan-" + direction, duration: 5.625, camera: { move: "slow-pan-" + direction, speed: "slow", intensity: 1.08 } });
    assert.equal(camera.move, "pan-" + direction);
  }
});

test("subject focus controls the zoom anchor and validates normalized coordinates", () => {
  const leftSubject = cameraFor({ id: "woodcutter-left", duration: 5.625, camera: { move: "slow-zoom-in", focusX: 0.28, focusY: 0.52, intensity: 1.2, moveDuration: 3.2 } });
  assert.equal(leftSubject.transformOrigin, "28% 52%");
  assert.equal(leftSubject.toScale, 1.2);
  assert.equal(leftSubject.moveDuration, 3.2);
  assert.throws(() => cameraFor({ id: "bad-focus", duration: 4, camera: { focusX: 1.2 } }), /focus coordinates/);
});

test("image-aware camera settings validate flicker and pan strength", () => {
  const camera = cameraFor({ id: "magic", duration: 6, camera: { move: "slow-zoom-in", intensity: 1.06, focusX: 0.72, focusY: 0.58, flickerStrength: 0.08, panAmount: 2.8 } });
  assert.equal(camera.flickerStrength, 0.08);
  const staticShot = cameraFor({ id: "closeup", duration: 4, camera: { move: "static", intensity: 1 } });
  assert.equal(staticShot.fromScale, 1);
  assert.equal(staticShot.toScale, 1);
  assert.equal(camera.panAmount, 2.8);
  assert.equal(camera.transformOrigin, "72% 58%");
  assert.throws(() => cameraFor({ id: "too-bright", duration: 6, camera: { flickerStrength: 0.2 } }), /flickerStrength/);
  assert.throws(() => cameraFor({ id: "too-much-pan", duration: 6, camera: { panAmount: 5 } }), /panAmount/);
});

test("flicker timeline is emitted only when the director requests it", () => {
  const html = '<script>tl.fromTo("#magic-world",{scale:1},{scale:1.1,duration:6,ease:"none"},0);</script>';
  const camera = cameraFor({ id: "magic", duration: 6, camera: { move: "static", focusX: 0.72, focusY: 0.58, flickerStrength: 0.08 } });
  const directed = applyCameraTimeline(html, "magic", camera);
  assert.match(directed, /magic-atmosphere.*repeat:12/);
  assert.match(directed, /circle at 72% 58%/);
  const quiet = cameraFor({ id: "quiet", duration: 6, camera: { move: "static" } });
  assert.doesNotMatch(applyCameraTimeline(html.replaceAll("magic", "quiet"), "quiet", quiet), /atmosphere.*repeat/);
});

test("invalid intensity and duration are rejected", () => {
  assert.throws(() => cameraFor({ id: "bad", duration: 4, camera: { move: "slow-zoom-in", intensity: 1.8 } }), /intensity/);
  assert.throws(() => cameraFor({ id: "bad", duration: 4, camera: { move: "fast-zoom-in", moveDuration: 8 } }), /moveDuration/);
});

test("legacy left/right camera hints remain supported", () => {
  assert.equal(inferCamera({ id: "old", duration: 4, camera: "left" }).move, "pan-left");
});

test("camera pass replaces the shared world transform and preserves overlays", () => {
  const html = '<script>tl.fromTo("#scene-01-world",{scale:1},{scale:1.1,duration:8,ease:"none"},0);tl.fromTo("#scene-01-title",{opacity:0},{opacity:1},0);</script>';
  const camera = cameraFor({ id: "scene-01", duration: 8, camera: { move: "fast-zoom-in", speed: "fast", moveDuration: 1 } });
  const updated = applyCameraTimeline(html, "scene-01", camera);
  assert.match(updated, /#scene-01-world.*transformOrigin/);
  assert.match(updated, /#scene-01-world.*duration:1/);
  assert.match(updated, /#scene-01-title/);
  assert.throws(() => applyCameraTimeline('<script>no camera target</script>', "scene-01", camera), /Could not locate/);
});

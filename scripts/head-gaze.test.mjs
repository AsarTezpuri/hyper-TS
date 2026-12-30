import test from "node:test";
import assert from "node:assert/strict";
import { headOverlayMarkup, headOverlayStyles, headGazeTimeline } from "./apply-head-gaze.mjs";

const head = { src: "assets/characters/hare-head.png", x: 50, y: 20, width: 28, height: 24, originX: 50, originY: 75 };
const hare = { id: "hare", speaker: "Hare", fromX: 20, toX: 30, startAt: 0, duration: 4 };
const tortoise = { id: "tortoise", speaker: "Tortoise", fromX: 75, toX: 70, startAt: 0, duration: 4 };

test("head overlay markup and styles keep the head independently controllable", () => {
  assert.match(headOverlayMarkup(hare, head), /hare-head/);
  assert.match(headOverlayStyles(hare, head), /transform-origin:50% 75%/);
  assert.match(headOverlayStyles(hare, head), /opacity:1/);
});

test("listener head turns toward the active speaker on the correct side", () => {
  const timeline = headGazeTimeline(tortoise, head, [hare, tortoise], [
    { speaker: "Hare", start: 1, duration: 1, autoDirection: { emotion: "panic" } }
  ], 0, 4);
  assert.match(timeline, /rotation:-9\.45/);
  assert.match(timeline, /duration:0\.24/);
});

test("head gaze is clipped to both characters' visible intervals", () => {
  const shortListener = { ...tortoise, startAt: 0.8, duration: 0.4 };
  const timeline = headGazeTimeline(shortListener, head, [hare, shortListener], [
    { speaker: "Hare", start: 0.5, duration: 1.5 }
  ], 0, 4);
  assert.match(timeline, /},0\.8000\)/);
  assert.match(timeline, /},1\.2000\)/);
});

test("head gaze ignores the listener's own dialogue and missing head assets", () => {
  assert.equal(headGazeTimeline(tortoise, head, [hare, tortoise], [
    { speaker: "Tortoise", start: 1, duration: 1 }
  ], 0, 4), "");
  assert.equal(headGazeTimeline(tortoise, null, [hare, tortoise], [
    { speaker: "Hare", start: 1, duration: 1 }
  ], 0, 4), "");
});

import test from "node:test";
import assert from "node:assert/strict";
import { characterStyles, characterMarkup, characterTimeline } from "./character-motion.mjs";

const character = {
  id: "hare", frames: ["assets/characters/hare-000.png", "assets/characters/hare-001.png"],
  motion: "run", fps: 10, fromX: 8, toX: 78, y: 62, width: 24, height: 48,
  startAt: 0.5, duration: 3, flipX: false
};

test("character layer uses bounded percentage placement and frame assets", () => {
  const css = characterStyles([character]);
  const html = characterMarkup([character]);
  assert.match(css, /left:0/);
  assert.match(css, /top:62%/);
  assert.match(html, /hare-frame-0/);
  assert.match(html, /hare-frame-1/);
});

test("character timeline advances position and cycles supplied frames", () => {
  const timeline = characterTimeline([character]);
  assert.match(timeline, /left:"8%"/);
  assert.match(timeline, /left:"78%"/);
  assert.match(timeline, /hare-frame-1/);
  assert.match(timeline, /ease:"none"/);
});

test("single-frame characters remain supported for non-walk motion", () => {
  const single = { ...character, frames: ["assets/characters/tortoise-000.png"], motion: "idle", fromX: 44, toX: 44 };
  const timeline = characterTimeline([single]);
  assert.match(timeline, /tortoise/);
});

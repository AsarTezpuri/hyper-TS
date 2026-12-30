import test from "node:test";
import assert from "node:assert/strict";
import { expressionOverlayMarkup, expressionOverlayStyles, expressionTimeline } from "./apply-character-expressions.mjs";

const character = { id: "hare", speaker: "Hare", startAt: 0.5, duration: 3, flipX: false };
const expressions = {
  neutral: "assets/characters/hare-expression-neutral.png",
  panic: "assets/characters/hare-expression-panic.png",
  regret: "assets/characters/hare-expression-regret.png"
};

test("expression overlays are separate transparent full-character layers", () => {
  const markup = expressionOverlayMarkup(character, expressions);
  const css = expressionOverlayStyles(character, expressions);
  assert.match(markup, /hare-expression-panic/);
  assert.match(markup, /hare-expression-regret/);
  assert.match(css, /position:absolute;inset:0/);
  assert.match(css, /object-fit:contain;opacity:0/);
});

test("expression timeline follows only the matching character's dialogue emotion", () => {
  const timeline = expressionTimeline(character, expressions, [
    { speaker: "Tortoise", start: 1, duration: 1, emotion: "calm" },
    { speaker: "Hare", start: 1, duration: 1.2, emotion: "panic" },
    { speaker: "Hare", start: 2.5, duration: 0.8, emotion: "regret" }
  ], 0, 5);
  assert.match(timeline, /hare-expression-panic.*opacity:1.*1/);
  assert.match(timeline, /hare-expression-regret.*opacity:1.*2\.5/);
  assert.match(timeline, /opacity:1},2\.2/);
  assert.doesNotMatch(timeline, /calm/);
});

test("expression overlays reset to neutral and hide when the character exits", () => {
  const timeline = expressionTimeline(character, expressions, [
    { speaker: "Hare", start: 1, duration: 1, emotion: "panic" }
  ], 0, 5);
  assert.match(timeline, /hare-expression-neutral/);
  assert.match(timeline, /opacity:0},3\.5/);
});

test("characters without configured expression assets generate no overlay", () => {
  assert.equal(expressionOverlayMarkup(character, {}), "");
  assert.equal(expressionOverlayStyles(character, {}), "");
  assert.equal(expressionTimeline(character, {}, [], 0, 5), "");
});

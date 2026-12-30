
import test from "node:test";
import assert from "node:assert/strict";
import { gait } from "./upstream/gait.ts";
import { lineArtCharacterMarkup, lineArtCharacterTimeline } from "./renderer.mjs";

test("upstream gait solver produces stable walk, shuffle and run poses", () => {
  for (const kind of ["walk","shuffle","run"]) {
    const solver = gait({kind});
    const pose = solver.pose(0.25);
    assert.equal(pose.feet.length, 2);
    assert.ok(pose.hip.every(Number.isFinite));
    assert.ok(pose.feet.every(foot => foot.knee.every(Number.isFinite) && foot.ankle.every(Number.isFinite)));
    assert.ok(solver.speed > 0);
  }
});

test("line-art character markup is isolated and configurable", () => {
  const html = lineArtCharacterMarkup({id:"woodcutter",left:40,top:55,width:18,height:44});
  assert.match(html,/woodcutter-lineart-leg-a/);
  assert.match(html,/left:40%/);
  assert.throws(()=>lineArtCharacterMarkup({id:"bad id"}),/safe id/);
});

test("line-art timeline samples deterministic articulated poses within character lifetime", () => {
  const timeline = lineArtCharacterTimeline({id:"woodcutter",gait:"walk",startAt:1,duration:2},5,10);
  assert.match(timeline,/woodcutter-lineart-leg-a/);
  assert.match(timeline,/woodcutter-lineart-arm-b/);
  assert.match(timeline,/1\.0000/);
  assert.doesNotMatch(timeline,/3\.1000/);
});

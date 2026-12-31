
import test from "node:test";
import assert from "node:assert/strict";
import { gait } from "./upstream/gait.ts";
import { lineArtCharacterMarkup, lineArtCharacterTimeline, lineArtGaitDrive, lineArtGaitOptions } from "./renderer.mjs";
import { lineArtActionTimeline, normalizeLineArtActions } from "./actions.mjs";
import { normalizeTimedMotionActions } from "../motion/contract.mjs";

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
  assert.match(html,/id="woodcutter-lineart-leg-a"/);
  assert.match(html,/id="woodcutter-lineart-leg-a-shape"/);
  assert.match(html,/id="woodcutter-lineart-arm-b"/);
  assert.match(html,/transform-origin:50% 8%/);
  assert.match(html,/left:40%/);
  const mirrored = lineArtCharacterMarkup({id:"hero",facing:"left"});
  assert.doesNotMatch(mirrored,/transform:translate/);
  assert.throws(()=>lineArtCharacterMarkup({id:"bad id"}),/safe id/);
});

test("shared speed and stride controls tune the line-art gait solver", () => {
  const normal = lineArtGaitOptions({ gait: "walk", speed: 1, strideLength: 1 });
  const faster = lineArtGaitOptions({ gait: "walk", speed: 2, strideLength: 1.5 });
  assert.equal(faster.period, normal.period / 2);
  assert.equal(faster.stride, normal.stride * 1.5);
});

test("line-art timeline samples deterministic articulated poses within character lifetime", () => {
  const timeline = lineArtCharacterTimeline({id:"woodcutter",gait:"walk",startAt:1,duration:2},5,10);
  assert.match(timeline,/woodcutter-lineart-leg-a/);
  assert.match(timeline,/woodcutter-lineart-arm-b/);
  assert.match(timeline,/xPercent:-50,yPercent:-50,scale:1,scaleX:1/);
  assert.match(timeline,/duration:0\.1000,ease:"none"/);
  assert.match(timeline,/1\.0000/);
  assert.doesNotMatch(timeline,/3\.1000/);
  assert.throws(() => lineArtCharacterTimeline({id:"hero",gait:"fly",duration:1},4),/gait/);
  assert.throws(() => lineArtCharacterTimeline({id:"hero",startAt:3,duration:2},4),/lifetime/);
});


// The same blend envelope is passed into the upstream gait solver's pose(phase, go) argument.
test("gait eases into stationary actions and resumes after their blend-out", () => {
  const [stop] = normalizeLineArtActions({ actions: [{ type: "stop", start: 1, duration: 1 }] }, 4);
  assert.equal(lineArtGaitDrive(1, [stop]), 1);
  assert.ok(lineArtGaitDrive(1.09, [stop]) < 0.6);
  assert.equal(lineArtGaitDrive(1.18, [stop]), 0);
  assert.equal(lineArtGaitDrive(1.5, [stop]), 0);
  assert.ok(lineArtGaitDrive(1.82, [stop]) < 0.2);
  assert.ok(lineArtGaitDrive(1.99, [stop]) > 0.99);
  assert.equal(lineArtGaitDrive(2, [stop]), 1);
  const [wave] = normalizeLineArtActions({ actions: [{ type: "wave", start: 1, duration: 1 }] }, 4);
  assert.equal(lineArtGaitDrive(1.5, [wave]), 1);
});

test("line-art action contract validates gesture timing and emits head/body/arm motion", () => {
  const character = { id: "woodcutter", actions: [
    { type: "wave", start: 1, duration: 1.2, repeat: 3 },
    { type: "bow", start: 3, duration: 0.8 }
  ] };
  const normalized = normalizeLineArtActions(character, 5);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].repeat, 3);
  assert.equal(normalized[0].blendIn, 0.18);
  assert.equal(normalized[0].blendOut, 0.22);
  const timeline = lineArtActionTimeline(character, 5);
  assert.match(timeline, /rotation:-58[^}]*duration:0\.180,ease:"power2.out"/);
  assert.match(timeline, /rotation:0[^}]*duration:0\.220,ease:"power2.inOut"/);
  assert.match(timeline, /woodcutter-lineart-head/);
  assert.match(timeline, /woodcutter-lineart-body/);
  assert.match(timeline, /woodcutter-lineart-arm-b/);
  const linear = lineArtActionTimeline(character, 5, "linear");
  assert.match(linear, /ease:"none"/);
  const turnLeft = lineArtActionTimeline({ id: "performer", actions: [{ type: "turn", start: 1, duration: 0.8 }] }, 4, "ease-in-out", "left");
  assert.match(turnLeft, /scaleX:1[^}]*ease:"power2.inOut"/);
  assert.match(turnLeft, /scaleX:-1/);
  assert.throws(() => lineArtActionTimeline(character, 5, "bounce"), /easing/);
  assert.throws(() => normalizeLineArtActions({ actions: [{ type: "teleport", start: 0, duration: 1 }] }, 5), /Unsupported/);
  assert.throws(() => normalizeLineArtActions({ actions: [{ type: "wave", start: 4.5, duration: 1 }] }, 5), /Invalid timing/);
  assert.throws(() => normalizeLineArtActions({ actions: [{ type: "bow", start: 0, duration: 1, blendIn: 0.8, blendOut: 0.4 }] }, 5), /blend values/);
});

test("line-art pose library supports stop, sit, rise, jump and fall articulation", () => {
  const actions = ["stop", "sit", "rise", "jump", "fall"];
  for (const type of actions) {
    const timeline = lineArtActionTimeline({ id: "performer", actions: [{ type, start: 1, duration: 0.8 }] }, 4);
    assert.match(timeline, /performer-lineart-body/);
    assert.match(timeline, /performer-lineart-leg-a/);
    assert.match(timeline, /performer-lineart-leg-b/);
  }
  assert.throws(() => normalizeLineArtActions({ actions: [{ type: "wave", start: 0, duration: 1, repeat: "many" }] }, 5), /Invalid timing/);
});

test("line-art root transform is GSAP-owned and honors initial facing", () => {
  const timeline = lineArtCharacterTimeline({id:"hero",facing:"left",scale:1.2,gait:"walk",duration:1},2,8);
  assert.match(timeline,/xPercent:-50,yPercent:-50,scale:1.2,scaleX:-1/);
  assert.doesNotMatch(lineArtCharacterMarkup({id:"hero"}),/transform:translate/);
});

test("director gait windows start, hold and settle movement at authored beat times", () => {
  const [window] = normalizeTimedMotionActions([
    { type: "walk", start: 1, duration: 2, blendIn: 0.2, blendOut: 0.3 }
  ], 4, ["walk"]);
  assert.equal(lineArtGaitDrive(0.99, [], [window]), 0);
  assert.equal(lineArtGaitDrive(1, [], [window]), 0);
  assert.ok(lineArtGaitDrive(1.15, [], [window]) > 0.8);
  assert.equal(lineArtGaitDrive(1.5, [], [window]), 1);
  assert.ok(lineArtGaitDrive(2.7, [], [window]) > 0.8);
  assert.equal(lineArtGaitDrive(3, [], [window]), 0);
  assert.equal(lineArtGaitDrive(2, [{ type: "stop", start: 1.5, duration: 1, blendIn: 0, blendOut: 0 }], [window]), 0);
  assert.throws(() => lineArtCharacterTimeline({
    id: "hero", gait: "walk", duration: 2,
    gaitWindows: [{ type: "walk", start: 1.5, duration: 1 }]
  }, 2), /Invalid timing/);
});

test("legacy line-art characters keep continuous gait when no director windows are supplied", () => {
  assert.equal(lineArtGaitDrive(1, [], null), 1);
});

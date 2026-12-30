import test from "node:test";
import assert from "node:assert/strict";
import { characterStyles, characterMarkup, characterTimeline, characterDialogueIntervals, listenerReactionTimeline, interactionTimeline, sceneObjectStyles, sceneObjectMarkup, sceneObjectFlightMarkup, objectInteractionTimeline } from "./character-motion.mjs";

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
  assert.match(timeline, /hare-frame-0/);
  assert.doesNotMatch(timeline, /hare-frame-1/);
});

const speakingCharacter = {
  ...character, id: "hare", speaker: "Hare",
  mouth: { closed: "assets/characters/hare-mouth-closed.png", open: "assets/characters/hare-mouth-open.png", x: 48, y: 32, width: 16, height: 9 }
};

test("mouth poses follow audio-energy events for the matching speaker", () => {
  const css = characterStyles([speakingCharacter]);
  const html = characterMarkup([speakingCharacter]);
  const timeline = characterTimeline([speakingCharacter], [
    { speaker: "Tortoise", start: 2, duration: 1, mouthActivity: [{ time: 0, open: true }] },
    { speaker: "Hare", start: 3, duration: 1.2, mouthActivity: [{ time: 0, open: true }, { time: 0.32, open: false }] }
  ], 2, 4);
  assert.match(css, /#hare-mouth/);
  assert.match(html, /hare-mouth-open/);
  assert.match(html, /hare-mouth-closed/);
  assert.match(timeline, /hare-mouth-open/);
  assert.match(timeline, /opacity:1/);
  assert.match(timeline, /1.32/);
  assert.ok(timeline.includes("opacity:0},3.5"));
  assert.ok(html.includes('style="opacity:0"'));
});

test("characters without mouth assets retain their existing timeline", () => {
  const timeline = characterTimeline([character], [{ speaker: "Hare", start: 1, duration: 2 }], 0, 5);
  assert.doesNotMatch(timeline, /mouth/);
});

test("dialogue intervals clip cleanly to scene and character boundaries", () => {
  const c = { ...speakingCharacter, startAt: 0.5, duration: 2 };
  const intervals = characterDialogueIntervals(c, [
    { speaker: "Hare", start: 1.5, duration: 1.5 },
    { speaker: "Hare", start: 4.1, duration: 1 },
    { speaker: "Tortoise", start: 2, duration: 1 }
  ], 2, 2);
  assert.deepEqual(intervals.map(({ start, end }) => ({ start, end })), [{ start: 0.5, end: 1 }]);
});

test("dialogue beginning before a scene is clipped to its first frame", () => {
  const c = { ...speakingCharacter, startAt: 0, duration: 3 };
  const intervals = characterDialogueIntervals(c, [
    { speaker: "Hare", start: 1, duration: 2 }
  ], 2, 3);
  assert.deepEqual(intervals.map(({ start, end }) => ({ start, end })), [{ start: 0, end: 1 }]);
});

test("mouth pose inherits audio state when a character appears mid-word", () => {
  const c = { ...speakingCharacter, startAt: 0, duration: 3 };
  const timeline = characterTimeline([c], [
    { speaker: "Hare", start: 1, duration: 2, mouthActivity: [
      { time: 0.2, open: true }, { time: 1.1, open: false }
    ] }
  ], 2, 3);
  assert.match(timeline, /opacity:1},0/);
  assert.match(timeline, /opacity:0},0/);
  assert.match(timeline, /opacity:1},0.2/);
});

test("dialogue emotion drives restrained body-language gestures for the active speaker", () => {
  const c = { ...speakingCharacter, startAt: 0, duration: 4 };
  const timeline = characterTimeline([c], [
    { speaker: "Tortoise", start: 0.5, duration: 1, autoDirection: { emotion: "calm", intensity: "subtle" } },
    { speaker: "Hare", start: 1, duration: 1.2, autoDirection: { emotion: "panic", intensity: "strong" } },
    { speaker: "Hare", start: 2.5, duration: 0.8, autoDirection: { emotion: "regret", intensity: "moderate" } }
  ], 0, 4);
  assert.match(timeline, /rotation:-9/);
  assert.match(timeline, /rotation:-2\.88/);
  assert.match(timeline, /scale:1\.035/);
  assert.match(timeline, /scale:0\.985/);
  assert.match(timeline, /ease:"sine.out"/);
});

test("neutral dialogue and unrelated speakers do not invent body gestures", () => {
  const c = { ...speakingCharacter, startAt: 0, duration: 4 };
  const timeline = characterTimeline([c], [
    { speaker: "Tortoise", start: 0.5, duration: 1, autoDirection: { emotion: "panic", intensity: "strong" } },
    { speaker: "Hare", start: 2, duration: 1, autoDirection: { emotion: "neutral", intensity: "subtle" } }
  ], 0, 4);
  assert.doesNotMatch(timeline, /sine\.out/);
});

test("non-speaking character reacts and turns toward the active speaker", () => {
  const hare = { ...speakingCharacter, id: "hare", fromX: 20, toX: 30 };
  const tortoise = { ...speakingCharacter, id: "tortoise", speaker: "Tortoise", fromX: 75, toX: 70, startAt: 0, duration: 4 };
  const dialogues = [
    { speaker: "Hare", start: 1, duration: 1.1, autoDirection: { emotion: "panic" } },
    { speaker: "Tortoise", start: 2.5, duration: 0.8, autoDirection: { emotion: "calm" } }
  ];
  const reaction = listenerReactionTimeline(tortoise, [hare, tortoise], dialogues, 0, 4);
  assert.match(reaction, /rotation:-2.2/);
  assert.match(reaction, /y:"-=0.85vh"/);
  assert.doesNotMatch(reaction, /2.5/);
});

test("listener reaction does not run for a character without a speaker identity", () => {
  const silent = { ...character, speaker: null };
  assert.equal(listenerReactionTimeline(silent, [speakingCharacter], [
    { speaker: "Hare", start: 1, duration: 1 }
  ], 0, 4), "");
});


test("two-character approach choreography moves both characters toward a shared meeting point", () => {
  const hare = { id: "hare", fromX: 15, toX: 35, startAt: 0, duration: 5 };
  const tortoise = { id: "tortoise", fromX: 85, toX: 75, startAt: 0, duration: 5 };
  const timeline = interactionTimeline([hare, tortoise], [
    { type: "approach", actor: "hare", target: "tortoise", start: 2, duration: 1 }
  ], 5);
  assert.match(timeline, /#hare.*x:"/);
  assert.match(timeline, /#tortoise.*x:"/);
  assert.match(timeline, /power2.inOut/);
});

test("reach, face, recoil and retreat cues produce distinct actor actions", () => {
  const hare = { id: "hare", fromX: 20, toX: 20, startAt: 0, duration: 5 };
  const tortoise = { id: "tortoise", fromX: 70, toX: 70, startAt: 0, duration: 5 };
  for (const type of ["reach", "face", "recoil", "retreat"]) {
    const timeline = interactionTimeline([hare, tortoise], [
      { type, actor: "hare", target: "tortoise", start: 1, duration: 0.8 }
    ], 5);
    assert.ok(timeline.length > 0, type + " should produce an action");
    assert.match(timeline, /#hare/);
  }
});

test("arm overlays render as independent pivoted layers and support wave/point cues", () => {
  const hare = {
    id: "hare", fromX: 20, toX: 20, startAt: 0, duration: 5,
    frames: ["hare.png"], arms: {
      right: { image: "hare-arm.png", x: 58, y: 38, width: 42, height: 38, pivotX: 12, pivotY: 18, rotation: 0 }
    }
  };
  const css = characterStyles([hare]);
  const html = characterMarkup([hare]);
  assert.match(css, /transform-origin:12% 18%/);
  assert.match(css, /opacity:1/);
  assert.match(html, /hare-arm-right/);
  assert.match(html, /hare-arm.png/);
  const lifetime = characterTimeline([hare]);
  assert.match(lifetime, /hare-arm-right.*opacity:1/);
  assert.match(lifetime, /hare-arm-right.*opacity:0/);
  for (const type of ["wave", "point", "reach"]) {
    const timeline = interactionTimeline([hare, { id: "tortoise", fromX: 75, toX: 75, startAt: 0, duration: 5 }], [
      { type, actor: "hare", target: "tortoise", arm: "right", start: 1, duration: 0.8 }
    ], 5);
    assert.match(timeline, /hare-arm-right/);
  }
});

test("two-segment arms render a nested forearm and animate the elbow independently", () => {
  const hare = {
    id: "hare", fromX: 20, toX: 20, startAt: 0, duration: 5,
    frames: ["hare.png"], arms: {
      right: {
        upper: { image: "upper.png", x: 58, y: 38, width: 42, height: 38, pivotX: 12, pivotY: 18 },
        forearm: { image: "forearm.png", x: 55, y: 48, width: 88, height: 88, pivotX: 10, pivotY: 18 },
        hand: { image: "hand.png", x: 78, y: 64, width: 42, height: 42, pivotX: 12, pivotY: 50 }
      }
    }
  };
  const css = characterStyles([hare]);
  const html = characterMarkup([hare]);
  assert.match(css, /hare-arm-right-forearm/);
  assert.match(html, /forearm.png/);
  assert.match(html, /hand.png/);
  assert.match(css, /hare-arm-right-hand/);
  assert.ok(html.indexOf("hare-arm-right-forearm") > html.indexOf("hare-arm-right"));
  const timeline = interactionTimeline([hare, { id: "tortoise", fromX: 75, toX: 75, startAt: 0, duration: 5 }], [
    { type: "wave", actor: "hare", target: "tortoise", arm: "right", start: 1, duration: 0.8 }
  ], 5);
  assert.match(timeline, /hare-arm-right-forearm/);
  assert.match(timeline, /hare-arm-right-hand/);
  assert.match(timeline, /rotation:"\+=-32"/);
});

test("handshake cue coordinates both characters and requires both selected arms", () => {
  const arm = { image: "arm.png", forearm: { image: "forearm.png" }, hand: { image: "hand.png" } };
  const hare = { id: "hare", fromX: 20, toX: 20, startAt: 0, duration: 5, arms: { right: arm } };
  const tortoise = { id: "tortoise", fromX: 70, toX: 70, startAt: 0, duration: 5, arms: { left: arm } };
  const timeline = interactionTimeline([hare, tortoise], [
    { type: "handshake", actor: "hare", target: "tortoise", arm: "right", targetArm: "left", start: 1, duration: 0.8 }
  ], 5);
  assert.match(timeline, /#hare-arm-right/);
  assert.match(timeline, /#tortoise-arm-left/);
  assert.match(timeline, /#hare-arm-right-forearm/);
  assert.match(timeline, /#tortoise-arm-left-hand/);
  assert.throws(() => interactionTimeline([hare, { id: "bare", fromX: 70, toX: 70, startAt: 0, duration: 5 }], [
    { type: "handshake", actor: "hare", target: "bare", start: 1 }
  ], 5), /arm overlays on both/);
});

test("wave and point cues require the selected arm overlay", () => {
  const hare = { id: "hare", fromX: 20, toX: 20, startAt: 0, duration: 5 };
  const tortoise = { id: "tortoise", fromX: 75, toX: 75, startAt: 0, duration: 5 };
  assert.throws(() => interactionTimeline([hare, tortoise], [
    { type: "wave", actor: "hare", target: "tortoise", start: 1 }
  ], 5), /needs the right arm overlay/);
});

test("interaction duration reserves time for handshake recovery", () => {
  const hare = { id: "hare", fromX: 20, toX: 20, startAt: 0, duration: 5, arms: { right: { image: "arm.png" } } };
  const tortoise = { id: "tortoise", fromX: 70, toX: 70, startAt: 0, duration: 5, arms: { left: { image: "arm.png" } } };
  assert.throws(() => interactionTimeline([hare, tortoise], [
    { type: "handshake", actor: "hare", target: "tortoise", start: 1, duration: 0.2 }
  ], 5), /Invalid interaction timing/);
  const timeline = interactionTimeline([hare, tortoise], [
    { type: "handshake", actor: "hare", target: "tortoise", targetArm: "left", start: 1, duration: 0.8 }
  ], 5);
  assert.match(timeline, /duration:0\.62/);
  assert.match(timeline, /duration:\.18/);
});

test("interaction cues must fit inside both characters visible windows", () => {
  const hare = { id: "hare", fromX: 20, toX: 20, startAt: 0, duration: 5 };
  const late = { id: "late", fromX: 70, toX: 70, startAt: 2, duration: 2 };
  assert.throws(() => interactionTimeline([hare, late], [
    { type: "approach", actor: "hare", target: "late", start: 1, duration: 0.8 }
  ], 5), /visible windows/);
  assert.throws(() => interactionTimeline([hare, late], [
    { type: "approach", actor: "hare", target: "late", start: 3, duration: 1.2 }
  ], 5), /visible windows/);
  assert.doesNotThrow(() => interactionTimeline([hare, late], [
    { type: "approach", actor: "hare", target: "late", start: 2.2, duration: 0.8 }
  ], 5));
});

test("interaction cues reject unknown characters, unsupported actions and invalid timing", () => {
  const hare = { id: "hare", fromX: 20, toX: 20, startAt: 0, duration: 5 };
  const tortoise = { id: "tortoise", fromX: 70, toX: 70, startAt: 0, duration: 5 };
  assert.throws(() => interactionTimeline([hare], [{ type: "approach", actor: "hare", target: "missing", start: 1 }], 5), /valid actor and target/);
  assert.throws(() => interactionTimeline([hare, tortoise], [{ type: "teleport", actor: "hare", target: "tortoise", start: 1 }], 5), /Unsupported interaction type/);
  assert.throws(() => interactionTimeline([hare, tortoise], [{ type: "approach", actor: "hare", target: "tortoise", start: 4.8, duration: 1 }], 5), /Invalid interaction timing/);
});

test("scene object pickup and release cues require the owning character hand", () => {
  const objects = [{ id:"hare-carrot", character:"hare", arm:"right", image:"carrot.png", x:76, y:62, width:18, height:18 }];
  const characters = [{ id:"hare", fromX:50, toX:50, y:55, startAt:0, duration:5, arms:{right:{hand:{}}} }];
  assert.match(sceneObjectStyles(objects), /opacity:0/);
  assert.match(sceneObjectMarkup(objects)[0].marker, /hare-carrot/);
  const nested = characterMarkup([{id:"hare",frames:["hare.png"],arms:{right:{image:"upper.png",forearm:{image:"forearm.png"},hand:{image:"hand.png"}}}}], objects);
  assert.match(nested, /arm-right-hand.*hare-carrot/);
  const timeline = objectInteractionTimeline(objects, [
    {type:"pickup",actor:"hare",object:"hare-carrot",start:1,duration:.8},
    {type:"release",actor:"hare",object:"hare-carrot",start:3,duration:.8}
  ], characters, 5);
  assert.match(timeline,/back.out/);
  assert.match(timeline,/power2.in/);
  assert.throws(() => objectInteractionTimeline(objects,[{type:"pickup",actor:"hare",object:"hare-carrot",start:1}], [{...characters[0],arms:{}}],5),/needs a hand overlay/);
  assert.throws(() => objectInteractionTimeline(objects,[{type:"release",actor:"hare",object:"hare-carrot",start:1}],characters,5),/released before pickup/);
  assert.throws(() => objectInteractionTimeline(objects,[{type:"pickup",actor:"hare",object:"hare-carrot",start:1},{type:"pickup",actor:"hare",object:"hare-carrot",start:2}],characters,5),/already held/);
});

test("object handoff validates both hand rigs and animates a visible flight between characters", () => {
  const objects = [{ id:"parcel", character:"hare", arm:"right", image:"parcel.png", x:80, y:55, width:16, height:16 }];
  const hare = { id:"hare", fromX:20, toX:20, y:60, startAt:0, duration:5, arms:{right:{hand:{}}} };
  const tortoise = { id:"tortoise", fromX:75, toX:75, y:58, startAt:0, duration:5, arms:{left:{hand:{}}} };
  const html = characterMarkup([
    {id:"hare",frames:["hare.png"],arms:{right:{image:"upper.png",forearm:{image:"forearm.png"},hand:{image:"hand.png"}}}},
    {id:"tortoise",frames:["tortoise.png"],arms:{left:{image:"upper2.png",forearm:{image:"forearm2.png"},hand:{image:"hand2.png"}}}}
  ], objects);
  assert.match(html,/parcel-handoff-tortoise-left/);
  assert.match(sceneObjectFlightMarkup(objects),/parcel-flight/);
  const timeline = objectInteractionTimeline(objects,[
    {type:"pickup",actor:"hare",object:"parcel",start:1,duration:.6},
    {type:"handoff",actor:"hare",target:"tortoise",object:"parcel",start:2,duration:1,targetArm:"left"},
  ],[hare,tortoise],5);
  assert.match(timeline,/parcel-flight/);
  assert.match(timeline,/parcel-handoff-tortoise-left/);
  const afterHandoff = objectInteractionTimeline(objects,[{type:"pickup",actor:"hare",object:"parcel",start:1,duration:.6},{type:"handoff",actor:"hare",target:"tortoise",object:"parcel",start:2,duration:1,targetArm:"left"},{type:"release",actor:"tortoise",object:"parcel",arm:"left",start:3.2,duration:.6}],[hare,tortoise],5);
  assert.match(afterHandoff,/parcel-handoff-tortoise-left.*power2.in/);
  const thrown = objectInteractionTimeline(objects,[{type:"pickup",actor:"hare",object:"parcel",start:1,duration:.6},{type:"throw",actor:"hare",target:"tortoise",object:"parcel",start:2,duration:.8,targetArm:"left"}],[hare,tortoise],5);
  assert.match(thrown,/rotation:180/);
  assert.match(thrown,/rotation:360/);
  const roundTrip = objectInteractionTimeline(objects,[{type:"pickup",actor:"hare",object:"parcel",start:1,duration:.6},{type:"handoff",actor:"hare",target:"tortoise",object:"parcel",start:2,duration:1,targetArm:"left"},{type:"throw",actor:"tortoise",target:"hare",object:"parcel",start:3.2,duration:.8,targetArm:"right"}],[hare,tortoise],5);
  assert.match(roundTrip,/parcel-handoff-hare-right/);
  assert.throws(()=>objectInteractionTimeline(objects,[{type:"pickup",actor:"hare",object:"parcel",start:1},{type:"handoff",actor:"hare",target:"tortoise",object:"parcel",start:2,targetArm:"left"},{type:"release",actor:"tortoise",object:"parcel",arm:"right",start:3}],[hare,tortoise],5),/active hand/);
  assert.match(timeline,/left:.*47\.50%/);
  const placed = objectInteractionTimeline(objects,[{type:"pickup",actor:"hare",object:"parcel",start:1,duration:.6},{type:"place",actor:"hare",object:"parcel",start:2,duration:1,landX:42,landY:72,bounceHeight:3}],[hare,tortoise],5);
  assert.match(placed,/bounce\\.out/);
  assert.match(placed,/42\\.00%/);
  const pickupAgain = objectInteractionTimeline(objects,[{type:"pickup",actor:"hare",object:"parcel",start:1},{type:"place",actor:"hare",object:"parcel",start:2,landX:42,landY:72},{type:"pickup",actor:"hare",object:"parcel",start:3}],[hare,tortoise],5);
  assert.match(pickupAgain,/parcel-flight.*opacity:0/);
  assert.throws(()=>objectInteractionTimeline(objects,[{type:"pickup",actor:"hare",object:"parcel",start:1},{type:"place",actor:"hare",object:"parcel",start:2,landX:140}],[hare,tortoise],5),/landing coordinates/);
  assert.throws(()=>objectInteractionTimeline(objects,[
    {type:"pickup",actor:"hare",object:"parcel",start:1},
    {type:"handoff",actor:"hare",target:"tortoise",object:"parcel",start:2}
  ],[hare,{...tortoise,arms:{}}],5),/authored right hand rig/);
  assert.throws(()=>objectInteractionTimeline(objects,[
    {type:"handoff",actor:"hare",target:"tortoise",object:"parcel",start:1}
  ],[hare,tortoise],5),/before pickup/);
});

test("prop actions coordinate shoulder elbow and wrist on a fully rigged arm", () => {
  const arm = {
    upper: { image: "upper.png", rotation: 2 },
    forearm: { image: "forearm.png", rotation: -3 },
    hand: { image: "hand.png", rotation: 1 }
  };
  const hare = { id:"hare", fromX:20, toX:20, y:60, startAt:0, duration:5, arms:{right:arm} };
  const objects = [{ id:"parcel", character:"hare", arm:"right", image:"parcel.png", x:70, y:55, width:16, height:16 }];
  const timeline = objectInteractionTimeline(objects, [
    { type:"pickup", actor:"hare", object:"parcel", start:1, duration:.8 },
    { type:"place", actor:"hare", object:"parcel", start:2, duration:1, landX:42, landY:70 }
  ], [hare], 5);
  assert.match(timeline, /#hare-arm-right.*rotation:"\+=-9"/);
  assert.match(timeline, /#hare-arm-right-forearm.*rotation:"\+=-24"/);
  assert.match(timeline, /#hare-arm-right-hand.*rotation:"\+=12"/);
  assert.match(timeline, /#hare-arm-right-forearm.*rotation:0/);
  assert.match(timeline, /#hare-arm-right-hand.*rotation:0/);
});

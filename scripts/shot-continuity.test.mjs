import test from "node:test";
import assert from "node:assert/strict";
import { validateShotContinuity } from "./shot-continuity.mjs";

const base = {
  scenes: [
    { id: "scene-01", duration: 4 },
    {
      id: "scene-02", duration: 4,
      continuity: {
        fromScene: "scene-01",
        cutType: "match-action",
        subject: "woodcutter",
        screenDirection: "left-to-right",
        actionBefore: "right hand reaches toward the pond",
        actionAfter: "right hand continues reaching toward the water",
        props: [{ id: "iron-axe", before: "slipping from hand", after: "falling toward water", reason: "The cut preserves the same uninterrupted action." }],
        reason: "Continue the same movement across the cut."
      }
    }
  ]
};

test("validates an explicit action match and reports its continuity metadata", () => {
  const report = validateShotContinuity(base);
  assert.equal(report.checkedTransitions, 1);
  assert.equal(report.transitions[0].fromScene, "scene-01");
  assert.equal(report.transitions[0].cutType, "match-action");
  assert.equal(report.transitions[0].propCount, 1);
});

test("legacy manifests without continuity metadata remain valid", () => {
  assert.deepEqual(validateShotContinuity({ scenes: [{ id: "one" }, { id: "two" }] }), {
    checkedTransitions: 0,
    transitions: []
  });
});

test("rejects a link that skips the immediately preceding scene", () => {
  const manifest = structuredClone(base);
  manifest.scenes.unshift({ id: "scene-00", duration: 2 });
  manifest.scenes[2].continuity.fromScene = "scene-00";
  assert.throws(() => validateShotContinuity(manifest), /immediately preceding scene/);
});

test("rejects incomplete action-match direction and action handoff", () => {
  const manifest = structuredClone(base);
  manifest.scenes[1].continuity.actionAfter = "";
  manifest.scenes[1].continuity.screenDirection = "diagonal";
  assert.throws(() => validateShotContinuity(manifest), /actionBefore and actionAfter|screenDirection/);
});

test("requires a target for eyeline cuts", () => {
  const manifest = { scenes: [
    { id: "one" },
    { id: "two", continuity: { fromScene: "one", cutType: "eyeline", reason: "Follow the look." } }
  ] };
  assert.throws(() => validateShotContinuity(manifest), /eyelineTarget/);
});

test("requires a clear reason for graphic and sound bridges", () => {
  const graphic = { scenes: [
    { id: "one" },
    { id: "two", continuity: { fromScene: "one", cutType: "graphic-match", graphicBefore: "round moon", graphicAfter: "round lantern" } }
  ] };
  assert.throws(() => validateShotContinuity(graphic), /needs a reason/);
  const sound = { scenes: [
    { id: "one" },
    { id: "two", continuity: { fromScene: "one", cutType: "sound-bridge", soundSource: "footsteps", soundBehavior: "continues under cut", reason: "Carry the approach." } }
  ] };
  assert.equal(validateShotContinuity(sound).checkedTransitions, 1);
});

test("rejects duplicate scene ids and malformed prop state records", () => {
  const duplicate = { scenes: [{ id: "one" }, { id: "one" }] };
  assert.throws(() => validateShotContinuity(duplicate), /unique/);
  const manifest = structuredClone(base);
  manifest.scenes[1].continuity.props[0].after = "";
  assert.throws(() => validateShotContinuity(manifest), /before and after states/);
});

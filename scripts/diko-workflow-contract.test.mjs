import test from "node:test";
import assert from "node:assert/strict";
import { validateDikoWorkflow } from "./diko-workflow-contract.mjs";

const complete = {
  schemaVersion: 1,
  story: { id: "story-001", sourceSha256: "a".repeat(64) },
  screenplay: {
    status: "ready",
    shots: [{ id: "shot-01", sceneId: "scene-01", order: 1, duration: 4,
      purpose: "Reveal the slipping axe", visualBeat: "The woodcutter reaches toward the pond",
      dialogueRefs: ["dialogue-woodcutter-01"] }]
  },
  imagePlan: {
    status: "ready",
    assets: [{ id: "char-woodcutter", role: "character-reference", description: "Approved woodcutter identity reference" },
      { id: "pond-plate", role: "location-plate", description: "Forest pond layout and lighting" }],
    shotAssets: [{ shotId: "shot-01", assetIds: ["char-woodcutter", "pond-plate"] }]
  },
  directorPlan: {
    status: "ready",
    shots: [{ shotId: "shot-01", attention: "The slipping axe", cameraIntent: "Restrained push toward the pond",
      beats: [{ at: 0, duration: 1, subject: "woodcutter", action: "anticipate", keyPose: "Hand hesitates as axe slips" }] }]
  },
  filmDirector: { status: "ready", blockers: [], handoffs: [
    { from: "screenwriter", to: "image", artifactRef: "screenplay:story-001" },
    { from: "image", to: "director", artifactRef: "image-plan:story-001" },
    { from: "director", to: "film-director", artifactRef: "director-plan:story-001" }
  ] }
};

test("accepts a complete four-tool workflow and reports production readiness", () => {
  const report = validateDikoWorkflow(complete);
  assert.equal(report.productionReady, true);
  assert.equal(report.shotCount, 1);
  assert.equal(report.assetCount, 2);
});

test("allows incomplete stages without falsely declaring production readiness", () => {
  const workflow = structuredClone(complete);
  workflow.imagePlan.status = "pending";
  workflow.filmDirector.status = "pending";
  assert.equal(validateDikoWorkflow(workflow).productionReady, false);
});

test("rejects dialogue rewriting in the screenplay output", () => {
  const workflow = structuredClone(complete);
  workflow.screenplay.shots[0].dialogueText = "rewritten dialogue";
  assert.throws(() => validateDikoWorkflow(workflow), /cannot rewrite or store dialogue text/);
});

test("rejects image links to unknown screenplay shots and assets", () => {
  const workflow = structuredClone(complete);
  workflow.imagePlan.shotAssets[0] = { shotId: "unknown-shot", assetIds: ["unknown-asset"] };
  assert.throws(() => validateDikoWorkflow(workflow), /must reference a screenplay shot/);
});

test("rejects director beats that exceed the source shot duration", () => {
  const workflow = structuredClone(complete);
  workflow.directorPlan.shots[0].beats[0].duration = 8;
  assert.throws(() => validateDikoWorkflow(workflow), /timing must fit inside its screenplay shot/);
});

test("does not allow the AI Film Director to mark blocked work as production-ready", () => {
  const workflow = structuredClone(complete);
  workflow.filmDirector.blockers = ["Missing approved location plate"];
  assert.throws(() => validateDikoWorkflow(workflow), /cannot be ready until/);
});

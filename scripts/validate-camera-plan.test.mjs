import test from "node:test";
import assert from "node:assert/strict";
import { validateCameraPlan } from "./validate-camera-plan.mjs";

const manifest = {
  scenes: [
    { id:"wide", image:"wide.png", duration:6, camera:{move:"slow-zoom-in",intensity:1.1,focusX:.5,focusY:.5,moveDuration:6,flickerStrength:0,reason:"Push toward the subject."} },
    { id:"close", image:"close.png", duration:5, camera:{move:"static",intensity:1,focusX:.5,focusY:.4,moveDuration:5,flickerStrength:0,reason:"Already a close-up; hold."} }
  ]
};

test("accepts individually directed image-backed scenes", () => {
  assert.deepEqual(validateCameraPlan(manifest), {imageSceneCount:2,directedSceneCount:2});
});

test("rejects image-backed scenes without a camera plan", () => {
  assert.throws(() => validateCameraPlan({scenes:[{id:"missing",image:"x.png",duration:5}]}), /no authored camera direction/);
});

test("rejects invalid focal points and unsupported flicker strength", () => {
  assert.throws(() => validateCameraPlan({scenes:[{...manifest.scenes[0],camera:{...manifest.scenes[0].camera,focusX:2,flickerStrength:.4}}]}), /focal point/);
});

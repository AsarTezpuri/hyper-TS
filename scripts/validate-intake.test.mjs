import test from "node:test";
import assert from "node:assert/strict";
import { validateIntake } from "./validate-intake.mjs";

const complete = {
  artStyle: "Ghibli",
  aspectRatio: "9:16",
  platform: "Reels",
  downloadQuality: "720p",
  videoType: "motion-based"
};

test("accepts a complete creator intake and selects the matching platform profile", () => {
  const result = validateIntake(complete);
  assert.equal(result.safeZoneProfile, "instagram-reels-ui");
  assert.equal(result.safeZoneStatus, "profile-selected; layout integration pending");
});

test("rejects every missing required answer instead of guessing", () => {
  assert.throws(() => validateIntake({}), error =>
    error.validationErrors?.length === 5 &&
    error.validationErrors.some(message => message.startsWith("artStyle is required")) &&
    error.validationErrors.some(message => message.startsWith("platform is required"))
  );
});

test("rejects values outside the creator poll choices", () => {
  assert.throws(() => validateIntake({ ...complete, downloadQuality: "4K" }), /downloadQuality must be one of/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { validateIntake } from "./validate-intake.mjs";

const complete = {
  artStyle: "Ghibli",
  aspectRatio: "9:16",
  platform: "Reels",
  downloadQuality: "720p"
};

test("accepts a complete creator intake and selects the matching platform profile", () => {
  const result = validateIntake(complete);
  assert.equal(result.safeZoneProfile, "instagram-reels-ui");
  assert.deepEqual(result.safeZone, { top: 14, bottom: 24, left: 8, right: 18 });
  assert.equal(result.safeZoneStatus, "conservative composition insets; platform UI may vary");
  assert.equal(Object.hasOwn(result, "videoType"), false);
});

test("rejects every missing required answer instead of guessing", () => {
  assert.throws(() => validateIntake({}), error =>
    error.validationErrors?.length === 4 &&
    error.validationErrors.some(message => message.startsWith("artStyle is required")) &&
    error.validationErrors.some(message => message.startsWith("platform is required"))
  );
});

test("rejects values outside the creator poll choices", () => {
  assert.throws(() => validateIntake({ ...complete, downloadQuality: "4K" }), /downloadQuality must be one of/);
});

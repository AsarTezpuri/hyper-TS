import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export const INTAKE_OPTIONS = {
  artStyle: ["Ghibli", "Anime", "Noir", "Comic", "Vintage"],
  aspectRatio: ["9:16", "16:9"],
  platform: ["Reels", "Shorts", "YouTube"],
  downloadQuality: ["240p", "480p", "720p", "1080p"],
  videoType: ["image-based", "motion-based"]
};

export const SAFE_ZONE_PROFILES = {
  Reels: { top: 14, bottom: 24, left: 8, right: 18 },
  Shorts: { top: 12, bottom: 22, left: 8, right: 16 },
  YouTube: { top: 8, bottom: 10, left: 7, right: 7 }
};

export function validateIntake(values) {
  const errors = [];
  const normalized = {};
  for (const [field, options] of Object.entries(INTAKE_OPTIONS)) {
    const value = String(values[field] ?? "").trim();
    if (!value) {
      errors.push(field + " is required; choose one of: " + options.join(", "));
    } else if (!options.includes(value)) {
      errors.push(field + " must be one of: " + options.join(", "));
    } else {
      normalized[field] = value;
    }
  }
  if (errors.length) {
    const error = new Error("Creator intake is incomplete or invalid:\n- " + errors.join("\n- "));
    error.validationErrors = errors;
    throw error;
  }
  return {
    ...normalized,
    safeZoneProfile: normalized.platform === "YouTube" ? "youtube-landscape-ui" :
      normalized.platform === "Reels" ? "instagram-reels-ui" : "youtube-shorts-ui",
    safeZone: SAFE_ZONE_PROFILES[normalized.platform],
    safeZoneStatus: "conservative composition insets; platform UI may vary"
  };
}

if (process.argv[1] && import.meta.url === new URL("file://" + path.resolve(process.argv[1])).href) {
  const values = {
    artStyle: process.env.ART_STYLE,
    aspectRatio: process.env.VIDEO_ASPECT,
    platform: process.env.PLATFORM,
    downloadQuality: process.env.DOWNLOAD_QUALITY,
    videoType: process.env.VIDEO_TYPE
  };
  const intake = validateIntake(values);
  const output = path.resolve(process.env.INTAKE_OUTPUT || "artifacts/intake-report.json");
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(intake, null, 2) + "\n");
  console.log("Creator intake validated: " + JSON.stringify(intake));
}

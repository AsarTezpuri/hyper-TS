const STAGE_STATUS = new Set(["pending", "ready", "blocked"]);
const ASSET_ROLES = new Set(["character-reference", "location-plate", "prop-reference", "keyframe", "background", "effect"]);
const DIRECTOR_ACTIONS = new Set(["anticipate", "move", "hold", "settle", "react", "reveal", "transfer", "follow-through"]);

function issue(errors, message) { errors.push(message); }
function isRecord(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function requireStatus(stage, label, errors) {
  if (!isRecord(stage)) { issue(errors, label + " must be an object."); return false; }
  if (!STAGE_STATUS.has(stage.status)) issue(errors, label + ".status must be pending, ready or blocked.");
  return true;
}

/**
 * Validate the shared, versioned hand-off envelope for the four Diko-inspired
 * methodologies. This validates metadata and references; it does not generate
 * dialogue, images, rigs or rendered footage.
 */
export function validateDikoWorkflow(workflow) {
  const errors = [];
  if (!isRecord(workflow)) throw new Error("Diko workflow must be an object.");
  if (workflow.schemaVersion !== 1) issue(errors, "schemaVersion must be 1.");
  if (!isRecord(workflow.story)) {
    issue(errors, "story must identify the immutable source story.");
  } else {
    if (!String(workflow.story.id || "").trim()) issue(errors, "story.id is required.");
    if (!/^[a-f0-9]{64}$/i.test(String(workflow.story.sourceSha256 || ""))) {
      issue(errors, "story.sourceSha256 must be a 64-character SHA-256 digest.");
    }
  }

  const screenplay = workflow.screenplay;
  const imagePlan = workflow.imagePlan;
  const directorPlan = workflow.directorPlan;
  const filmDirector = workflow.filmDirector;
  const screenplayOk = requireStatus(screenplay, "screenplay", errors);
  const imageOk = requireStatus(imagePlan, "imagePlan", errors);
  const directorOk = requireStatus(directorPlan, "directorPlan", errors);
  const filmOk = requireStatus(filmDirector, "filmDirector", errors);

  const shots = new Map();
  if (screenplayOk) {
    if (!Array.isArray(screenplay.shots)) issue(errors, "screenplay.shots must be an array.");
    else {
      for (const [index, shot] of screenplay.shots.entries()) {
        const label = "screenplay.shots[" + index + "]";
        if (!isRecord(shot)) { issue(errors, label + " must be an object."); continue; }
        if (!String(shot.id || "").trim() || shots.has(shot.id)) issue(errors, label + ".id must be present and unique.");
        else shots.set(shot.id, shot);
        if (!String(shot.sceneId || "").trim()) issue(errors, label + ".sceneId is required.");
        if (!Number.isInteger(shot.order) || shot.order < 1) issue(errors, label + ".order must be a positive integer.");
        if (!Number.isFinite(shot.duration) || shot.duration <= 0) issue(errors, label + ".duration must be positive.");
        if (!String(shot.purpose || "").trim() || !String(shot.visualBeat || "").trim()) {
          issue(errors, label + " needs purpose and visualBeat.");
        }
        if (!Array.isArray(shot.dialogueRefs) || shot.dialogueRefs.some(ref => typeof ref !== "string" || !ref.trim())) {
          issue(errors, label + ".dialogueRefs must contain stable source-dialogue IDs only.");
        }
        if (Object.keys(shot).some(key => /^dialogue(text|content)?$/i.test(key))) {
          issue(errors, label + " must reference source dialogue; it cannot rewrite or store dialogue text.");
        }
      }
      if (screenplay.status === "ready" && shots.size === 0) issue(errors, "A ready screenplay must contain at least one shot.");
    }
  }

  const assets = new Map();
  if (imageOk) {
    if (!Array.isArray(imagePlan.assets) || !Array.isArray(imagePlan.shotAssets)) {
      issue(errors, "imagePlan.assets and imagePlan.shotAssets must be arrays.");
    } else {
      for (const [index, asset] of imagePlan.assets.entries()) {
        const label = "imagePlan.assets[" + index + "]";
        if (!isRecord(asset)) { issue(errors, label + " must be an object."); continue; }
        if (!String(asset.id || "").trim() || assets.has(asset.id)) issue(errors, label + ".id must be present and unique.");
        else assets.set(asset.id, asset);
        if (!ASSET_ROLES.has(asset.role)) issue(errors, label + ".role is unsupported.");
        if (!String(asset.description || "").trim()) issue(errors, label + ".description is required.");
      }
      for (const [index, link] of imagePlan.shotAssets.entries()) {
        const label = "imagePlan.shotAssets[" + index + "]";
        if (!isRecord(link) || !shots.has(link.shotId)) { issue(errors, label + " must reference a screenplay shot."); continue; }
        if (!Array.isArray(link.assetIds) || link.assetIds.length === 0) issue(errors, label + ".assetIds must be a non-empty array.");
        else for (const assetId of link.assetIds) if (!assets.has(assetId)) issue(errors, label + " references unknown asset " + assetId + ".");
      }
    }
  }

  if (directorOk) {
    if (!Array.isArray(directorPlan.shots)) issue(errors, "directorPlan.shots must be an array.");
    else {
      const directed = new Set();
      for (const [index, shotPlan] of directorPlan.shots.entries()) {
        const label = "directorPlan.shots[" + index + "]";
        const sourceShot = shots.get(shotPlan?.shotId);
        if (!sourceShot) { issue(errors, label + " must reference a screenplay shot."); continue; }
        if (directed.has(shotPlan.shotId)) issue(errors, label + " duplicates a shot direction.");
        directed.add(shotPlan.shotId);
        if (!String(shotPlan.attention || "").trim() || !String(shotPlan.cameraIntent || "").trim()) {
          issue(errors, label + " needs attention and cameraIntent.");
        }
        if (!Array.isArray(shotPlan.beats)) { issue(errors, label + ".beats must be an array."); continue; }
        for (const [beatIndex, beat] of shotPlan.beats.entries()) {
          const beatLabel = label + ".beats[" + beatIndex + "]";
          if (!Number.isFinite(beat?.at) || beat.at < 0 || !Number.isFinite(beat?.duration) || beat.duration <= 0 ||
              !Number.isFinite(sourceShot.duration) || beat.at + beat.duration > sourceShot.duration + 0.001) {
            issue(errors, beatLabel + " timing must fit inside its screenplay shot.");
          }
          if (!DIRECTOR_ACTIONS.has(beat?.action)) issue(errors, beatLabel + ".action is unsupported.");
          if (!String(beat?.subject || "").trim() || !String(beat?.keyPose || "").trim()) {
            issue(errors, beatLabel + " needs subject and visible keyPose.");
          }
        }
      }
    }
  }

  if (filmOk) {
    if (!Array.isArray(filmDirector.blockers) || filmDirector.blockers.some(item => typeof item !== "string" || !item.trim())) {
      issue(errors, "filmDirector.blockers must be an array of non-empty strings.");
    }
    if (!Array.isArray(filmDirector.handoffs)) issue(errors, "filmDirector.handoffs must be an array.");
    else for (const [index, handoff] of filmDirector.handoffs.entries()) {
      if (!isRecord(handoff) || !String(handoff.from || "").trim() || !String(handoff.to || "").trim() ||
          !String(handoff.artifactRef || "").trim()) {
        issue(errors, "filmDirector.handoffs[" + index + "] needs from, to and artifactRef.");
      }
    }
    if (filmDirector.status === "ready" &&
        (!screenplayOk || !imageOk || !directorOk ||
         screenplay.status !== "ready" || imagePlan.status !== "ready" || directorPlan.status !== "ready" ||
         (Array.isArray(filmDirector.blockers) && filmDirector.blockers.length > 0))) {
      issue(errors, "filmDirector cannot be ready until screenplay, imagePlan and directorPlan are ready with no blockers.");
    }
  }

  if (errors.length) {
    const error = new Error("Diko workflow contract rejected:\n- " + errors.join("\n- "));
    error.validationErrors = errors;
    throw error;
  }
  return {
    schemaVersion: 1,
    storyId: workflow.story.id,
    shotCount: shots.size,
    assetCount: assets.size,
    stages: {
      screenplay: screenplay.status,
      imagePlan: imagePlan.status,
      directorPlan: directorPlan.status,
      filmDirector: filmDirector.status
    },
    productionReady: filmDirector.status === "ready"
  };
}
